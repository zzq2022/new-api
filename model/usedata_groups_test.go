package model

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestQuotaDataGroupAggregationAndFiltering(t *testing.T) {
	truncateTables(t)
	seedFlowLookupData(t)

	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "deepseek_v4_flash",
		CreatedAt: 3600,
		Count:     3,
		Quota:     30,
		TokenUsed: 1500,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "ds_32b",
		CreatedAt: 3600,
		Count:     2,
		Quota:     20,
		TokenUsed: 500,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    2,
		Username:  "bob",
		TokenID:   22,
		UseGroup:  "default",
		ModelName: "ds_32b",
		CreatedAt: 3600,
		Count:     4,
		Quota:     40,
		TokenUsed: 2000,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    2,
		Username:  "bob",
		TokenID:   22,
		UseGroup:  "",
		ModelName: "bge-m3",
		CreatedAt: 7200,
		Count:     1,
		Quota:     5,
		TokenUsed: 100,
	})

	allGroupRows, err := GetAllQuotaDatesByGroup(0, 10000, "")
	require.NoError(t, err)
	require.Len(t, allGroupRows, 3)

	byGroup := make(map[string]*GroupQuotaData, len(allGroupRows))
	for _, row := range allGroupRows {
		byGroup[row.UseGroup] = row
	}
	require.Contains(t, byGroup, "vip")
	assert.Equal(t, 5, byGroup["vip"].Count)
	assert.Equal(t, 2000, byGroup["vip"].TokenUsed)
	require.Contains(t, byGroup, "default")
	assert.Equal(t, 4, byGroup["default"].Count)
	assert.Equal(t, 2000, byGroup["default"].TokenUsed)
	require.Contains(t, byGroup, "")
	assert.Equal(t, 1, byGroup[""].Count)
	assert.Equal(t, 100, byGroup[""].TokenUsed)

	userGroupRows, err := GetQuotaDatesByGroupForUser(1, 0, 10000)
	require.NoError(t, err)
	require.Len(t, userGroupRows, 1)
	assert.Equal(t, "vip", userGroupRows[0].UseGroup)
	assert.Equal(t, 5, userGroupRows[0].Count)

	vipModels, err := GetAllQuotaDates(0, 10000, "", "vip")
	require.NoError(t, err)
	require.Len(t, vipModels, 2)
	for _, row := range vipModels {
		assert.Contains(t, []string{"deepseek_v4_flash", "ds_32b"}, row.ModelName)
	}

	vipKeys, err := GetAllQuotaDatesByKey(0, 10000, "", "vip")
	require.NoError(t, err)
	require.Len(t, vipKeys, 1)
	assert.Equal(t, 11, vipKeys[0].TokenID)
	assert.Equal(t, 2000, vipKeys[0].TokenUsed)
}

