package service

import (
	"bytes"
	"fmt"
	"net/url"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/xuri/excelize/v2"
)

const (
	ChannelExportSheetLedger  = "模型部署台账"
	ChannelExportSheetScripts = "模型测试脚本"

	defaultExportPlaceholderKey = "sk-<YOUR_API_KEY>"
	defaultExportEmptyCell      = "/"
	exportStatusEnabledText     = "启用中"
	exportStatusDisabledText    = "已停用"
)

// ChannelDeployMeta holds optional infrastructure/deployment metadata stored
// under channels.setting["deploy_meta"] (or legacy channels.other_info["deploy_meta"]).
type ChannelDeployMeta struct {
	NetworkEnv      string `json:"network_env,omitempty"`
	ServerOrder     string `json:"server_order,omitempty"`
	Region          string `json:"region,omitempty"`
	HostIP          string `json:"host_ip,omitempty"`
	GPUCards        string `json:"gpu_cards,omitempty"`
	RealModelName   string `json:"real_model_name,omitempty"`
	DeployRelation  string `json:"deploy_relation,omitempty"`
	MaxTotalTokens  string `json:"max_total_tokens,omitempty"`
	MaxInputTokens  string `json:"max_input_tokens,omitempty"`
	ModelPath       string `json:"model_path,omitempty"`
}

type ChannelExportOptions struct {
	GatewayURL string
	APIKey     string
}

type channelExportRow struct {
	networkEnv      string
	serverOrder     string
	region          string
	hostIP          string
	gpuCards        string
	modelName       string
	enabled         bool
	realModelName   string
	deployRelation  string
	endpointHost    string
	baseURL         string
	maxTotalTokens  string
	maxInputTokens  string
	gatewayURL      string
	apiKey          string
	modelPath       string
	remark          string
	mappedModelName string
}

type modelScriptKind int

const (
	modelScriptKindChat modelScriptKind = iota
	modelScriptKindEmbedding
	modelScriptKindRerank
	modelScriptKindASR
)

func detectModelScriptKind(modelName string) modelScriptKind {
	lower := strings.ToLower(strings.TrimSpace(modelName))
	switch {
	case strings.Contains(lower, "rerank"):
		return modelScriptKindRerank
	case strings.Contains(lower, "embed") || strings.HasPrefix(lower, "bge"):
		return modelScriptKindEmbedding
	case strings.Contains(lower, "asr") || strings.Contains(lower, "whisper"):
		return modelScriptKindASR
	default:
		return modelScriptKindChat
	}
}

func parseDeployMetaFromJSON(raw string) (ChannelDeployMeta, bool) {
	var meta ChannelDeployMeta
	if strings.TrimSpace(raw) == "" {
		return meta, false
	}
	var root map[string]any
	if err := common.UnmarshalJsonStr(raw, &root); err != nil {
		return meta, false
	}
	rawMeta, ok := root["deploy_meta"]
	if !ok || rawMeta == nil {
		return meta, false
	}
	encoded, err := common.Marshal(rawMeta)
	if err != nil {
		return meta, false
	}
	if err := common.Unmarshal(encoded, &meta); err != nil {
		return meta, false
	}
	return meta, true
}

func extractChannelDeployMeta(channel *model.Channel) ChannelDeployMeta {
	if channel == nil {
		return ChannelDeployMeta{}
	}
	if channel.Setting != nil {
		if meta, ok := parseDeployMetaFromJSON(*channel.Setting); ok {
			return meta
		}
	}
	if meta, ok := parseDeployMetaFromJSON(channel.OtherInfo); ok {
		return meta
	}
	return ChannelDeployMeta{}
}

func extractModelMapping(channel *model.Channel) map[string]string {
	if channel == nil || channel.ModelMapping == nil || strings.TrimSpace(*channel.ModelMapping) == "" {
		return nil
	}
	var mapping map[string]string
	if err := common.UnmarshalJsonStr(*channel.ModelMapping, &mapping); err != nil {
		return nil
	}
	return mapping
}

func parseBaseURLHostAndEndpoint(rawURL string) (host string, hostPort string, normalizedBase string) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return "", "", ""
	}
	normalizedBase = strings.TrimRight(trimmed, "/")
	parseTarget := trimmed
	if !strings.Contains(parseTarget, "://") {
		parseTarget = "http://" + parseTarget
	}
	parsed, err := url.Parse(parseTarget)
	if err != nil || parsed.Host == "" {
		return trimmed, trimmed, normalizedBase
	}
	return parsed.Hostname(), parsed.Host, normalizedBase
}

func fallbackSlash(value string) string {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return defaultExportEmptyCell
	}
	return trimmed
}

func buildGatewayCurl(gatewayURL string, apiKey string, modelName string) string {
	base := strings.TrimRight(strings.TrimSpace(gatewayURL), "/")
	if base == "" {
		base = "http://<GATEWAY_HOST>"
	}
	if !strings.Contains(base, "://") {
		base = "http://" + base
	}
	if !strings.HasSuffix(base, common.ModelGatewayPrefix) {
		base += common.ModelGatewayPrefix
	}
	key := strings.TrimSpace(apiKey)
	if key == "" {
		key = defaultExportPlaceholderKey
	}

	switch detectModelScriptKind(modelName) {
	case modelScriptKindEmbedding:
		return fmt.Sprintf(
			"curl -sS %s/v1/embeddings \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer %s\" \\\n  -d '{\"model\":\"%s\",\"input\":\"你好\"}'",
			base, key, modelName,
		)
	case modelScriptKindRerank:
		return fmt.Sprintf(
			"curl -sS %s/v1/rerank \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer %s\" \\\n  -d '{\"model\":\"%s\",\"query\":\"你好\",\"documents\":[\"测试文档1\",\"测试文档2\"]}'",
			base, key, modelName,
		)
	case modelScriptKindASR:
		return fmt.Sprintf(
			"curl -sS %s/v1/audio/transcriptions \\\n  -H \"Authorization: Bearer %s\" \\\n  -F \"model=%s\" \\\n  -F \"file=@test.wav\"",
			base, key, modelName,
		)
	default:
		return fmt.Sprintf(
			"curl -sS %s/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Bearer %s\" \\\n  -d '{\"model\":\"%s\",\"messages\":[{\"role\":\"user\",\"content\":\"你好\"}],\"stream\":false}'",
			base, key, modelName,
		)
	}
}

func buildDirectCurl(baseURL string, deployedModelName string) string {
	base := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if base == "" {
		return defaultExportEmptyCell
	}
	if !strings.Contains(base, "://") {
		base = "http://" + base
	}

	switch detectModelScriptKind(deployedModelName) {
	case modelScriptKindEmbedding:
		return fmt.Sprintf(
			"curl -sS %s/v1/embeddings \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"%s\",\"input\":\"你好\"}'",
			base, deployedModelName,
		)
	case modelScriptKindRerank:
		return fmt.Sprintf(
			"curl -sS %s/v1/rerank \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"%s\",\"query\":\"你好\",\"documents\":[\"测试文档1\",\"测试文档2\"]}'",
			base, deployedModelName,
		)
	case modelScriptKindASR:
		return fmt.Sprintf(
			"curl -sS %s/v1/audio/transcriptions \\\n  -F \"model=%s\" \\\n  -F \"file=@test.wav\"",
			base, deployedModelName,
		)
	default:
		return fmt.Sprintf(
			"curl -sS %s/v1/chat/completions \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"model\":\"%s\",\"messages\":[{\"role\":\"user\",\"content\":\"你好\"}],\"stream\":false}'",
			base, deployedModelName,
		)
	}
}

func buildExportRows(channels []*model.Channel, opts ChannelExportOptions) []channelExportRow {
	gatewayDisplay := strings.TrimSpace(opts.GatewayURL)
	if gatewayDisplay == "" {
		gatewayDisplay = defaultExportEmptyCell
	}
	apiKey := strings.TrimSpace(opts.APIKey)
	if apiKey == "" {
		apiKey = defaultExportPlaceholderKey
	}

	ipOrderMap := make(map[string]int)
	nextOrder := 1
	rows := make([]channelExportRow, 0, len(channels))

	for _, ch := range channels {
		if ch == nil {
			continue
		}
		meta := extractChannelDeployMeta(ch)
		mapping := extractModelMapping(ch)
		rawBaseURL := ""
		if ch.BaseURL != nil {
			rawBaseURL = *ch.BaseURL
		}
		parsedHost, hostPort, normalizedBase := parseBaseURLHostAndEndpoint(rawBaseURL)
		hostIP := strings.TrimSpace(meta.HostIP)
		if hostIP == "" {
			hostIP = parsedHost
		}
		serverOrder := strings.TrimSpace(meta.ServerOrder)
		if serverOrder == "" && hostIP != "" {
			idx, ok := ipOrderMap[hostIP]
			if !ok {
				idx = nextOrder
				ipOrderMap[hostIP] = idx
				nextOrder++
			}
			serverOrder = fmt.Sprintf("第%d台", idx)
		}

		remark := ""
		if ch.Remark != nil {
			remark = strings.TrimSpace(*ch.Remark)
		}

		models := ch.GetModels()
		if len(models) == 0 {
			models = []string{ch.Name}
		}

		for _, modelName := range models {
			modelName = strings.TrimSpace(modelName)
			if modelName == "" {
				continue
			}
			mappedName := modelName
			if mapping != nil {
				if target, ok := mapping[modelName]; ok && strings.TrimSpace(target) != "" {
					mappedName = strings.TrimSpace(target)
				}
			}
			realModelName := strings.TrimSpace(meta.RealModelName)
			if realModelName == "" {
				realModelName = mappedName
			}

			rows = append(rows, channelExportRow{
				networkEnv:      fallbackSlash(meta.NetworkEnv),
				serverOrder:     fallbackSlash(serverOrder),
				region:          fallbackSlash(meta.Region),
				hostIP:          fallbackSlash(hostIP),
				gpuCards:        fallbackSlash(meta.GPUCards),
				modelName:       modelName,
				enabled:         ch.Status == common.ChannelStatusEnabled,
				realModelName:   fallbackSlash(realModelName),
				deployRelation:  fallbackSlash(meta.DeployRelation),
				endpointHost:    fallbackSlash(hostPort),
				baseURL:         normalizedBase,
				maxTotalTokens:  fallbackSlash(meta.MaxTotalTokens),
				maxInputTokens:  fallbackSlash(meta.MaxInputTokens),
				gatewayURL:      gatewayDisplay,
				apiKey:          apiKey,
				modelPath:       fallbackSlash(meta.ModelPath),
				remark:          fallbackSlash(remark),
				mappedModelName: mappedName,
			})
		}
	}

	return rows
}

func BuildChannelsExcel(channels []*model.Channel, opts ChannelExportOptions) (*bytes.Buffer, error) {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()

	defaultSheet := f.GetSheetName(0)
	if err := f.SetSheetName(defaultSheet, ChannelExportSheetLedger); err != nil {
		return nil, err
	}
	if _, err := f.NewSheet(ChannelExportSheetScripts); err != nil {
		return nil, err
	}

	border := []excelize.Border{
		{Type: "left", Color: "D9D9D9", Style: 1},
		{Type: "right", Color: "D9D9D9", Style: 1},
		{Type: "top", Color: "D9D9D9", Style: 1},
		{Type: "bottom", Color: "D9D9D9", Style: 1},
	}

	headerStyle, err := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "FFFFFF", Size: 11},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"1F4E78"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border:    border,
	})
	if err != nil {
		return nil, err
	}
	cellStyle, err := f.NewStyle(&excelize.Style{
		Alignment: &excelize.Alignment{Vertical: "center", WrapText: true},
		Border:    border,
	})
	if err != nil {
		return nil, err
	}
	centerCellStyle, err := f.NewStyle(&excelize.Style{
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border:    border,
	})
	if err != nil {
		return nil, err
	}
	enabledStyle, err := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"00B050"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
		Border:    border,
	})
	if err != nil {
		return nil, err
	}
	disabledStyle, err := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"FF0000"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
		Border:    border,
	})
	if err != nil {
		return nil, err
	}
	linkStyle, err := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Color: "0563C1", Underline: "single"},
		Alignment: &excelize.Alignment{Vertical: "center", WrapText: true},
		Border:    border,
	})
	if err != nil {
		return nil, err
	}

	ledgerHeaders := []string{
		"网络环境", "序号", "区域", "IP地址", "占用卡编号",
		"模型调用名称", "模型启用状态", "模型真实名称", "模型部署关系",
		"模型实际的ip和端口号", "最大token总数", "最大输入token数",
		"网关地址", "模型调用时api-key", "模型接口测试脚本",
		"模型实际存放地址", "备注",
	}
	scriptHeaders := []string{
		"网络环境", "模型名称", "启用状态", "秘钥（api-key）",
		"网关测试脚本（通过令牌调用模型）", "宿主机模型测试脚本（直连模型服务）",
	}

	for colIdx, title := range ledgerHeaders {
		cell, _ := excelize.CoordinatesToCellName(colIdx+1, 1)
		_ = f.SetCellValue(ChannelExportSheetLedger, cell, title)
		_ = f.SetCellStyle(ChannelExportSheetLedger, cell, cell, headerStyle)
	}
	_ = f.SetRowHeight(ChannelExportSheetLedger, 1, 28)

	for colIdx, title := range scriptHeaders {
		cell, _ := excelize.CoordinatesToCellName(colIdx+1, 1)
		_ = f.SetCellValue(ChannelExportSheetScripts, cell, title)
		_ = f.SetCellStyle(ChannelExportSheetScripts, cell, cell, headerStyle)
	}
	_ = f.SetRowHeight(ChannelExportSheetScripts, 1, 28)

	rows := buildExportRows(channels, opts)
	// Map modelName -> first row number on Sheet 2 for hyperlink jump
	scriptRowByModel := make(map[string]int, len(rows))
	for i, row := range rows {
		sheetRow := i + 2
		if _, exists := scriptRowByModel[row.modelName]; !exists {
			scriptRowByModel[row.modelName] = sheetRow
		}

		statusText := exportStatusDisabledText
		statusStyle := disabledStyle
		if row.enabled {
			statusText = exportStatusEnabledText
			statusStyle = enabledStyle
		}

		// Populate Sheet 2 (Model Test Scripts)
		scriptVals := []any{
			row.networkEnv,
			row.modelName,
			statusText,
			row.apiKey,
			buildGatewayCurl(opts.GatewayURL, row.apiKey, row.modelName),
			buildDirectCurl(row.baseURL, row.mappedModelName),
		}
		for colIdx, val := range scriptVals {
			cell, _ := excelize.CoordinatesToCellName(colIdx+1, sheetRow)
			_ = f.SetCellValue(ChannelExportSheetScripts, cell, val)
			switch colIdx {
			case 0:
				_ = f.SetCellStyle(ChannelExportSheetScripts, cell, cell, centerCellStyle)
			case 2:
				_ = f.SetCellStyle(ChannelExportSheetScripts, cell, cell, statusStyle)
			default:
				_ = f.SetCellStyle(ChannelExportSheetScripts, cell, cell, cellStyle)
			}
		}
		_ = f.SetRowHeight(ChannelExportSheetScripts, sheetRow, 68)
	}

	// Populate Sheet 1 (Model Deployment Ledger)
	for i, row := range rows {
		sheetRow := i + 2
		statusText := exportStatusDisabledText
		statusStyle := disabledStyle
		if row.enabled {
			statusText = exportStatusEnabledText
			statusStyle = enabledStyle
		}
		scriptLinkLabel := fmt.Sprintf("模型 %s 接口测试脚本", row.modelName)

		ledgerVals := []any{
			row.networkEnv,
			row.serverOrder,
			row.region,
			row.hostIP,
			row.gpuCards,
			row.modelName,
			statusText,
			row.realModelName,
			row.deployRelation,
			row.endpointHost,
			row.maxTotalTokens,
			row.maxInputTokens,
			row.gatewayURL,
			row.apiKey,
			scriptLinkLabel,
			row.modelPath,
			row.remark,
		}
		for colIdx, val := range ledgerVals {
			cell, _ := excelize.CoordinatesToCellName(colIdx+1, sheetRow)
			_ = f.SetCellValue(ChannelExportSheetLedger, cell, val)
			switch colIdx {
			case 0, 1, 2:
				_ = f.SetCellStyle(ChannelExportSheetLedger, cell, cell, centerCellStyle)
			case 6:
				_ = f.SetCellStyle(ChannelExportSheetLedger, cell, cell, statusStyle)
			case 14:
				targetRow := scriptRowByModel[row.modelName]
				if targetRow <= 0 {
					targetRow = 2
				}
				linkTarget := fmt.Sprintf("'%s'!A%d", ChannelExportSheetScripts, targetRow)
				_ = f.SetCellHyperLink(ChannelExportSheetLedger, cell, linkTarget, "Location")
				_ = f.SetCellStyle(ChannelExportSheetLedger, cell, cell, linkStyle)
			default:
				_ = f.SetCellStyle(ChannelExportSheetLedger, cell, cell, cellStyle)
			}
		}
		_ = f.SetRowHeight(ChannelExportSheetLedger, sheetRow, 24)
	}

	ledgerWidths := map[string]float64{
		"A": 12, "B": 10, "C": 12, "D": 16, "E": 20,
		"F": 24, "G": 12, "H": 28, "I": 30, "J": 24,
		"K": 14, "L": 14, "M": 26, "N": 48, "O": 28,
		"P": 34, "Q": 32,
	}
	for col, width := range ledgerWidths {
		_ = f.SetColWidth(ChannelExportSheetLedger, col, col, width)
	}

	scriptWidths := map[string]float64{
		"A": 14, "B": 24, "C": 12, "D": 48, "E": 64, "F": 60,
	}
	for col, width := range scriptWidths {
		_ = f.SetColWidth(ChannelExportSheetScripts, col, col, width)
	}

	freeze := &excelize.Panes{
		Freeze:      true,
		YSplit:      1,
		TopLeftCell: "A2",
		ActivePane:  "bottomLeft",
	}
	_ = f.SetPanes(ChannelExportSheetLedger, freeze)
	_ = f.SetPanes(ChannelExportSheetScripts, freeze)

	f.SetActiveSheet(0)

	buf := new(bytes.Buffer)
	if err := f.Write(buf); err != nil {
		return nil, err
	}
	return buf, nil
}

// FilterChannelsForExport filters channels by optional group and enabled-only flag.
func FilterChannelsForExport(channels []*model.Channel, group string, enabledOnly bool) []*model.Channel {
	targetGroup := strings.TrimSpace(group)
	result := make([]*model.Channel, 0, len(channels))
	for _, ch := range channels {
		if ch == nil {
			continue
		}
		if enabledOnly && ch.Status != common.ChannelStatusEnabled {
			continue
		}
		if targetGroup != "" {
			groups := strings.Split(ch.Group, ",")
			if !slices.Contains(groups, targetGroup) {
				continue
			}
		}
		result = append(result, ch)
	}
	return result
}

