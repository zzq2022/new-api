package service

import (
	"bytes"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func strPtr(s string) *string { return &s }

func TestBuildChannelsExcelGeneratesTwoSheetsWithScriptsAndHyperlinks(t *testing.T) {
	channels := []*model.Channel{
		{
			Id:           1,
			Name:         "deepseek_v4_flash_chat",
			Status:       common.ChannelStatusEnabled,
			Models:       "deepseek_v4_flash_chat",
			Group:        "vip",
			BaseURL:      strPtr("http://192.168.0.200:1025"),
			ModelMapping: strPtr(`{"deepseek_v4_flash_chat":"deepseek_v4_flash"}`),
			Remark:       strPtr("用于对话系统"),
			OtherInfo:    `{"deploy_meta":{"network_env":"生产","server_order":"第一台","region":"上海紫港","gpu_cards":"[0,1,2,3,4,5,6,7]","real_model_name":"DeepSeek-V4-Flash-0731-w8a8","max_total_tokens":"681984","max_input_tokens":"681984","model_path":"/tpdata/models/DeepSeek-V4-Flash"}}`,
		},
		{
			Id:      2,
			Name:    "bge-reranker-v2-m3",
			Status:  common.ChannelStatusEnabled,
			Models:  "bge-reranker-v2-m3",
			Group:   "vip",
			BaseURL: strPtr("http://192.168.0.52:33313"),
			Setting: strPtr(`{"deploy_meta":{"network_env":"办公网","server_order":"第四台","region":"内网","gpu_cards":"[2]","real_model_name":"bge-reranker-v2-m3","deploy_relation":"单机单卡部署1个重排序模型","max_total_tokens":"8192","max_input_tokens":"8192","model_path":"/tpdata/models/bge-reranker-v2-m3"}}`),
		},
		{
			Id:      3,
			Name:    "qwen3-asr_1.7b",
			Status:  common.ChannelStatusEnabled,
			Models:  "qwen3-asr_1.7b",
			Group:   "vip",
			BaseURL: strPtr("http://192.168.0.51:33312"),
		},
		{
			Id:      4,
			Name:    "laya",
			Status:  common.ChannelStatusEnabled,
			Models:  "laya",
			Group:   "vip",
			BaseURL: strPtr("http://192.168.0.51:33313"),
		},
		{
			Id:      5,
			Name:    "disabled-model",
			Status:  common.ChannelStatusManuallyDisabled,
			Models:  "disabled-model",
			Group:   "default",
			BaseURL: strPtr("http://192.168.0.51:33399"),
		},
	}

	filtered := FilterChannelsForExport(channels, "vip", true)
	require.Len(t, filtered, 4)

	buf, err := BuildChannelsExcel(filtered, ChannelExportOptions{
		GatewayURL: "http://192.168.0.228:5175",
		APIKey:     "sk-test-key-1234",
	})
	require.NoError(t, err)
	require.Greater(t, buf.Len(), 0)

	workbook, err := excelize.OpenReader(bytes.NewReader(buf.Bytes()))
	require.NoError(t, err)
	defer func() { _ = workbook.Close() }()

	assert.Equal(t, []string{ChannelExportSheetLedger}, workbook.GetSheetList())

	ledgerRows, err := workbook.GetRows(ChannelExportSheetLedger)
	require.NoError(t, err)
	require.Len(t, ledgerRows, 5) // 1 header + 4 data rows
	assert.Len(t, ledgerRows[0], 19)

	// Row 1: deepseek_v4_flash_chat with deploy_meta in OtherInfo
	assert.Equal(t, "生产", ledgerRows[1][0])
	assert.Equal(t, "第一台", ledgerRows[1][1])
	assert.Equal(t, "192.168.0.200", ledgerRows[1][3])
	assert.Equal(t, "deepseek_v4_flash_chat", ledgerRows[1][5])
	assert.Equal(t, "deepseek_v4_flash", ledgerRows[1][6])
	assert.Equal(t, exportStatusEnabledText, ledgerRows[1][7])
	assert.Equal(t, "DeepSeek-V4-Flash-0731-w8a8", ledgerRows[1][8])
	assert.Equal(t, "192.168.0.200:1025", ledgerRows[1][10])
	assert.Equal(t, "sk-test-key-1234", ledgerRows[1][14])
	assert.Contains(t, ledgerRows[1][15], "/modelgw/v1/chat/completions")
	assert.Contains(t, ledgerRows[1][15], "sk-test-key-1234")
	assert.Contains(t, ledgerRows[1][16], "http://192.168.0.200:1025/v1/chat/completions")
	assert.Contains(t, ledgerRows[1][16], `"model":"deepseek_v4_flash"`)

	// Row 2: bge-reranker-v2-m3 reads deploy_meta from channel.Setting
	assert.Equal(t, "办公网", ledgerRows[2][0])
	assert.Equal(t, "第四台", ledgerRows[2][1])
	assert.Equal(t, "内网", ledgerRows[2][2])
	assert.Equal(t, "[2]", ledgerRows[2][4])
	assert.Equal(t, "单机单卡部署1个重排序模型", ledgerRows[2][9])
	assert.Equal(t, "8192", ledgerRows[2][11])
	assert.Contains(t, ledgerRows[2][15], "/modelgw/v1/rerank")
	assert.Contains(t, ledgerRows[2][16], "http://192.168.0.52:33313/v1/rerank")
	assert.Equal(t, "/tpdata/models/bge-reranker-v2-m3", ledgerRows[2][17])

	// Row 3: qwen3-asr_1.7b uses /v1/chat/completions with audio_url
	assert.Contains(t, ledgerRows[3][15], "/modelgw/v1/chat/completions")
	assert.Contains(t, ledgerRows[3][15], `"type":"audio_url"`)
	assert.Contains(t, ledgerRows[3][16], "http://192.168.0.51:33312/v1/chat/completions")

	// Row 4: laya uses /v1/systemone
	assert.Contains(t, ledgerRows[4][15], "/modelgw/v1/systemone")
	assert.Contains(t, ledgerRows[4][16], "http://192.168.0.51:33313/v1/systemone")
}

