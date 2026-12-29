package service

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/xuri/excelize/v2"
)

func TestBuildTokensExcelMasksKeysAndFormatsFields(t *testing.T) {
	allowIP := "10.0.0.1\n10.0.0.2"
	rawSecret := "PF8lMuV99meeytm497782438551846078eC6DdB8C45f9129"
	tokens := []*model.Token{
		{
			Id:             101,
			ApikeyName:     "VIP统一调用密钥",
			Name:           "vip-shared-key",
			Status:         common.TokenStatusEnabled,
			Key:            rawSecret,
			Group:          "app_grp",
			UnlimitedQuota: true,
			UsedQuota:      500000,
			CreatedTime:    1700000000,
			AccessedTime:   0,
			ExpiredTime:    -1,
			AllowIps:       &allowIP,
		},
		{
			Id:                 102,
			ApikeyName:         "测试禁用密钥",
			Name:               "disabled-key",
			Status:             common.TokenStatusDisabled,
			Key:                "ABCD1234567890EFGH",
			Group:              "",
			UnlimitedQuota:     false,
			RemainQuota:        250000,
			UsedQuota:          0,
			ModelLimitsEnabled: true,
			ModelLimits:        "deepseek_v4_flash,ds_32b",
			CreatedTime:        1700000000,
			AccessedTime:       1700003600,
			ExpiredTime:        1700086400,
		},
	}

	buf, err := BuildTokensExcel(tokens)
	require.NoError(t, err)

	wb, err := excelize.OpenReader(buf)
	require.NoError(t, err)
	defer func() { _ = wb.Close() }()

	rows, err := wb.GetRows(TokenExportSheetName)
	require.NoError(t, err)
	require.Len(t, rows, 3)

	assert.Equal(t, "VIP统一调用密钥", rows[1][1])
	assert.Equal(t, "已启用", rows[1][3])
	assert.NotContains(t, rows[1][4], rawSecret)
	assert.Contains(t, rows[1][4], "sk-")
	assert.Equal(t, "app_grp", rows[1][5])
	assert.Equal(t, "无限制", rows[1][6])
	assert.Equal(t, "10.0.0.1, 10.0.0.2", rows[1][9])
	assert.Equal(t, "未使用", rows[1][11])
	assert.Equal(t, "永不过期", rows[1][12])

	assert.Equal(t, "已禁用", rows[2][3])
	assert.Equal(t, "跟随用户", rows[2][5])
	assert.Equal(t, "deepseek_v4_flash,ds_32b", rows[2][8])
}

