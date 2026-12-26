package controller

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRelaySystemOneForwardsRawBodyAndResponse(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const requestPayload = `{"state":{"document":"测试订单"},"questions":{"refund_requested":{"type":"noul","instructions":"是否退款"}}}`
	const upstreamReply = `{"decisions":{"refund_requested":{"value":true}}}`

	var capturedPath string
	var capturedBody string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedPath = r.URL.Path
		body, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		capturedBody = string(body)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(upstreamReply))
	}))
	defer upstream.Close()

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	req := httptest.NewRequest(http.MethodPost, "/v1/systemone", bytes.NewBufferString(requestPayload))
	req.Header.Set("Content-Type", "application/json")
	c.Request = req
	c.Set("base_url", upstream.URL)
	c.Set("original_model", "laya")

	RelaySystemOne(c)

	assert.Equal(t, http.StatusOK, rec.Code)
	assert.Equal(t, "/v1/systemone", capturedPath)
	assert.JSONEq(t, requestPayload, capturedBody)
	assert.JSONEq(t, upstreamReply, rec.Body.String())
}

