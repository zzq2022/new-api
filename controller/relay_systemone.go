package controller

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
)

const (
	systemOneUpstreamPath = "/v1/systemone"
	defaultSystemOneModel = "laya"
)

// RelaySystemOne forwards non-OpenAI laya decision requests to the selected
// channel's /v1/systemone endpoint with full body/response passthrough and
// standard consume logging.
func RelaySystemOne(c *gin.Context) {
	startTime := time.Now()
	baseURL := strings.TrimRight(strings.TrimSpace(c.GetString("base_url")), "/")
	if baseURL == "" {
		c.JSON(http.StatusBadGateway, gin.H{
			"error": gin.H{
				"message": "upstream base_url is not configured for channel",
				"type":    "new_api_error",
			},
		})
		return
	}

	storage, err := common.GetBodyStorage(c)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": gin.H{
				"message": fmt.Sprintf("failed to read request body: %v", err),
				"type":    "new_api_error",
			},
		})
		return
	}

	targetURL := baseURL + systemOneUpstreamPath
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodPost, targetURL, storage)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": gin.H{
				"message": fmt.Sprintf("failed to build upstream request: %v", err),
				"type":    "new_api_error",
			},
		})
		return
	}

	contentType := c.GetHeader("Content-Type")
	if strings.TrimSpace(contentType) == "" {
		contentType = "application/json"
	}
	req.Header.Set("Content-Type", contentType)
	if accept := c.GetHeader("Accept"); accept != "" {
		req.Header.Set("Accept", accept)
	}

	client := service.GetHttpClient()
	if client == nil {
		client = http.DefaultClient
	}
	resp, err := client.Do(req)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{
			"error": gin.H{
				"message": fmt.Sprintf("upstream request failed: %v", err),
				"type":    "new_api_error",
			},
		})
		return
	}
	defer func() { _ = resp.Body.Close() }()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{
			"error": gin.H{
				"message": fmt.Sprintf("failed to read upstream response: %v", err),
				"type":    "new_api_error",
			},
		})
		return
	}

	if resp.StatusCode >= 200 && resp.StatusCode < 300 && model.LOG_DB != nil {
		modelName := strings.TrimSpace(c.GetString("original_model"))
		if modelName == "" {
			modelName = defaultSystemOneModel
		}
		useTimeSec := max(int(time.Since(startTime).Seconds()), 0)
		model.RecordConsumeLog(c, c.GetInt("id"), model.RecordConsumeLogParams{
			ChannelId:      c.GetInt("channel_id"),
			ModelName:      modelName,
			TokenName:      c.GetString("token_name"),
			TokenId:        c.GetInt("token_id"),
			UseTimeSeconds: useTimeSec,
			Group:          common.GetContextKeyString(c, constant.ContextKeyUsingGroup),
		})
	}

	respContentType := resp.Header.Get("Content-Type")
	if respContentType == "" {
		respContentType = "application/json; charset=utf-8"
	}
	c.Data(resp.StatusCode, respContentType, respBody)
}

