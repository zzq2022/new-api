package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/require"
)

func seedFlowQuotaData(t *testing.T, quotaData QuotaData) {
	t.Helper()
	require.NoError(t, DB.Create(&quotaData).Error)
}

func seedFlowLookupData(t *testing.T) {
	t.Helper()
	require.NoError(t, DB.Create(&Channel{Id: 1, Name: "east"}).Error)
	require.NoError(t, DB.Create(&Channel{Id: 2, Name: "west"}).Error)
	require.NoError(t, DB.Create(&Token{Id: 11, UserId: 1, Key: "sk-primary", Name: "primary"}).Error)
	require.NoError(t, DB.Create(&Token{Id: 22, UserId: 2, Key: "sk-backup", Name: "backup"}).Error)
	require.NoError(t, DB.Delete(&Token{Id: 11}).Error)
}

func TestGetFlowQuotaDataUsesQuotaDataRoleSpecificDimensions(t *testing.T) {
	truncateTables(t)
	seedFlowLookupData(t)

	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		NodeName:  "node-a",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "gpt-a",
		ChannelID: 1,
		CreatedAt: 1000,
		Count:     2,
		Quota:     100,
		TokenUsed: 40,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		NodeName:  "node-a",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "gpt-a",
		ChannelID: 1,
		CreatedAt: 1100,
		Count:     1,
		Quota:     50,
		TokenUsed: 20,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		NodeName:  "node-a",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "gpt-a",
		ChannelID: 2,
		CreatedAt: 1200,
		Count:     1,
		Quota:     25,
		TokenUsed: 10,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    2,
		Username:  "bob",
		NodeName:  "node-b",
		TokenID:   22,
		UseGroup:  "default",
		ModelName: "gpt-b",
		ChannelID: 1,
		CreatedAt: 1300,
		Count:     3,
		Quota:     70,
		TokenUsed: 30,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		ModelName: "legacy",
		CreatedAt: 1400,
		Count:     99,
		Quota:     999,
		TokenUsed: 999,
	})

	rootRows, err := GetFlowQuotaData(900, 2000, "", 0, common.RoleRootUser)
	require.NoError(t, err)
	require.Len(t, rootRows, 3)
	// Token 11 was soft-deleted, so its name is intentionally left empty for the
	// frontend to render a localized "deleted (id)" label instead.
	require.Equal(t, FlowQuotaData{
		UserID:      1,
		Username:    "alice",
		NodeName:    "node-a",
		TokenID:     11,
		TokenName:   "",
		UseGroup:    "vip",
		ChannelID:   1,
		ChannelName: "east",
		ModelName:   "gpt-a",
		TokenUsed:   60,
		Count:       3,
		Quota:       150,
	}, *rootRows[0])
	// A token that still exists resolves to its current name.
	require.Equal(t, 22, rootRows[1].TokenID)
	require.Equal(t, "backup", rootRows[1].TokenName)

	adminRows, err := GetFlowQuotaData(900, 2000, "alice", 0, common.RoleAdminUser)
	require.NoError(t, err)
	require.Len(t, adminRows, 2)
	require.Equal(t, 0, adminRows[0].TokenID)
	require.Empty(t, adminRows[0].TokenName)
	require.Empty(t, adminRows[0].NodeName)
	require.Equal(t, "alice", adminRows[0].Username)
	require.Equal(t, "vip", adminRows[0].UseGroup)
	require.Equal(t, "east", adminRows[0].ChannelName)
	require.Equal(t, 150, adminRows[0].Quota)

	selfRows, err := GetFlowQuotaData(900, 2000, "", 1, common.RoleCommonUser)
	require.NoError(t, err)
	require.Len(t, selfRows, 1)
	require.Empty(t, selfRows[0].Username)
	require.Equal(t, 0, selfRows[0].ChannelID)
	require.Empty(t, selfRows[0].ChannelName)
	require.Empty(t, selfRows[0].TokenName)
	require.Equal(t, "vip", selfRows[0].UseGroup)
	require.Equal(t, 175, selfRows[0].Quota)
}

func TestLogQuotaDataSplitsRowsByUseGroupTokenChannelAndNode(t *testing.T) {
	truncateTables(t)
	CacheQuotaDataLock.Lock()
	CacheQuotaData = make(map[string]*QuotaData)
	CacheQuotaDataLock.Unlock()

	LogQuotaData(QuotaDataLogParams{
		UserID:    1,
		Username:  "alice",
		ModelName: "gpt-a",
		CreatedAt: 3661,
		UseGroup:  "vip",
		TokenID:   11,
		ChannelID: 1,
		NodeName:  "node-a",
		Quota:     100,
		TokenUsed: 40,
	})
	LogQuotaData(QuotaDataLogParams{
		UserID:    1,
		Username:  "alice",
		ModelName: "gpt-a",
		CreatedAt: 3700,
		UseGroup:  "vip",
		TokenID:   11,
		ChannelID: 1,
		NodeName:  "node-a",
		Quota:     50,
		TokenUsed: 20,
	})
	LogQuotaData(QuotaDataLogParams{
		UserID:    1,
		Username:  "alice",
		ModelName: "gpt-a",
		CreatedAt: 3700,
		UseGroup:  "default",
		TokenID:   11,
		ChannelID: 1,
		NodeName:  "node-a",
		Quota:     25,
		TokenUsed: 10,
	})

	SaveQuotaDataCache()

	var rows []QuotaData
	require.NoError(t, DB.Order("quota DESC").Find(&rows).Error)
	require.Len(t, rows, 2)
	require.Equal(t, int64(3600), rows[0].CreatedAt)
	require.Equal(t, "vip", rows[0].UseGroup)
	require.Equal(t, 11, rows[0].TokenID)
	require.Equal(t, 1, rows[0].ChannelID)
	require.Equal(t, "node-a", rows[0].NodeName)
	require.Equal(t, 2, rows[0].Count)
	require.Equal(t, 150, rows[0].Quota)
	require.Equal(t, 60, rows[0].TokenUsed)
	require.Equal(t, "default", rows[1].UseGroup)
	require.Equal(t, 25, rows[1].Quota)
}

func TestGetQuotaDatesByKeyResolvesApikeyNameAndScopesUser(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.Create(&Token{Id: 11, UserId: 1, Key: "sk-dev-a", ApikeyName: "研发密钥A", Name: "dev-a"}).Error)
	require.NoError(t, DB.Create(&Token{Id: 22, UserId: 2, Key: "sk-ops-b", Name: "fallback-name"}).Error)
	require.NoError(t, DB.Delete(&Token{Id: 11}).Error)

	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		TokenID:   11,
		ModelName: "gpt-a",
		ChannelID: 1,
		CreatedAt: 3600,
		Count:     2,
		Quota:     100,
		TokenUsed: 40,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		TokenID:   11,
		ModelName: "gpt-b",
		ChannelID: 2,
		CreatedAt: 3600,
		Count:     3,
		Quota:     150,
		TokenUsed: 60,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    2,
		Username:  "bob",
		TokenID:   22,
		ModelName: "gpt-a",
		ChannelID: 1,
		CreatedAt: 3600,
		Count:     4,
		Quota:     200,
		TokenUsed: 80,
	})
	seedFlowQuotaData(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		TokenID:   999,
		ModelName: "gpt-a",
		CreatedAt: 7200,
		Count:     1,
		Quota:     25,
		TokenUsed: 10,
	})

	allRows, err := GetAllQuotaDatesByKey(3600, 7200, "")
	require.NoError(t, err)
	require.Len(t, allRows, 3)

	byToken := make(map[int]*KeyQuotaData, len(allRows))
	for _, row := range allRows {
		byToken[row.TokenID] = row
	}
	require.Equal(t, &KeyQuotaData{
		TokenID:    11,
		ApikeyName: "研发密钥A",
		TokenName:  "dev-a",
		CreatedAt:  3600,
		Count:      5,
		Quota:      250,
		TokenUsed:  100,
	}, byToken[11])
	require.Equal(t, &KeyQuotaData{
		TokenID:   22,
		TokenName: "fallback-name",
		CreatedAt: 3600,
		Count:     4,
		Quota:     200,
		TokenUsed: 80,
	}, byToken[22])
	require.Equal(t, &KeyQuotaData{
		TokenID:   999,
		CreatedAt: 7200,
		Count:     1,
		Quota:     25,
		TokenUsed: 10,
	}, byToken[999])

	aliceRows, err := GetAllQuotaDatesByKey(3600, 7200, "alice")
	require.NoError(t, err)
	require.Len(t, aliceRows, 2)
	for _, row := range aliceRows {
		require.NotEqual(t, 22, row.TokenID)
	}

	userRows, err := GetQuotaDatesByKeyForUser(1, 3600, 7200)
	require.NoError(t, err)
	require.Len(t, userRows, 2)
	for _, row := range userRows {
		require.NotEqual(t, 22, row.TokenID)
	}

	emptyRows, err := GetQuotaDatesByKeyForUser(0, 3600, 7200)
	require.NoError(t, err)
	require.Empty(t, emptyRows)
}

func TestGetDashboardSummaryMetrics(t *testing.T) {
	truncateTables(t)
	origLogDB := LOG_DB
	LOG_DB = DB
	t.Cleanup(func() {
		LOG_DB = origLogDB
	})
	require.NoError(t, DB.AutoMigrate(&Log{}))
	require.NoError(t, DB.Exec("DELETE FROM logs").Error)

	day1 := int64(1_700_000_000)
	day2 := day1 + dashboardSecondsPerDay
	// All tokens belong to the same admin user (user_id=1), using apikey_name as virtual user:
	// - Token 101 & 102 share apikey_name "张志庆01" -> counted as 1 virtual user on day 1
	// - Token 103 has apikey_name "张志庆02" -> 2nd virtual user on day 1
	// - Token 104 (user 2) has empty apikey_name, falls back to name "bob-cli" -> 3rd virtual user on day 1
	// Day 1: 3 virtual users; Day 2: 1 virtual user ("张志庆01")
	// Over 2-day window: (3 + 1) / 2 = 2.0 daily active virtual users
	tokens := []Token{
		{Id: 101, UserId: 1, Key: "k-101", ApikeyName: "张志庆01", Name: "zzq01-a"},
		{Id: 102, UserId: 1, Key: "k-102", ApikeyName: "张志庆01", Name: "zzq01-b"},
		{Id: 103, UserId: 1, Key: "k-103", ApikeyName: "张志庆02", Name: "zzq02"},
		{Id: 104, UserId: 2, Key: "k-104", ApikeyName: "", Name: "bob-cli"},
	}
	for i := range tokens {
		require.NoError(t, DB.Create(&tokens[i]).Error)
	}

	seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", TokenID: 101, ModelName: "m1", CreatedAt: day1, Count: 2, TokenUsed: 100})
	seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", TokenID: 102, ModelName: "m1", CreatedAt: day1 + 3600, Count: 1, TokenUsed: 50})
	seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", TokenID: 103, ModelName: "m1", CreatedAt: day1, Count: 1, TokenUsed: 80})
	seedFlowQuotaData(t, QuotaData{UserID: 2, Username: "bob", TokenID: 104, ModelName: "m1", CreatedAt: day1, Count: 1, TokenUsed: 70})
	seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", TokenID: 101, ModelName: "m1", CreatedAt: day2, Count: 1, TokenUsed: 60})

	// Overlapping consume logs around day1+100:
	// req1: [day1+95, day1+105] (use_time=10)
	// req2: [day1+98, day1+102] (use_time=4)
	// req3: [day1+100, day1+101] (use_time=0 -> min 1s)
	// => peak concurrency = 3 at day1+100; non-consume log is ignored
	logs := []Log{
		{UserId: 1, Username: "alice", Type: LogTypeConsume, CreatedAt: day1 + 105, UseTime: 10},
		{UserId: 2, Username: "bob", Type: LogTypeConsume, CreatedAt: day1 + 102, UseTime: 4},
		{UserId: 1, Username: "alice", Type: LogTypeConsume, CreatedAt: day1 + 101, UseTime: 0},
		{UserId: 1, Username: "alice", Type: LogTypeTopup, CreatedAt: day1 + 101, UseTime: 10},
	}
	for i := range logs {
		require.NoError(t, DB.Create(&logs[i]).Error)
	}

	globalMetrics, err := GetDashboardSummaryMetrics(day1, day2+dashboardSecondsPerDay-1, 0, "")
	require.NoError(t, err)
	require.Equal(t, 2.0, globalMetrics.DailyActiveUsers)
	require.Equal(t, 3, globalMetrics.PeakConcurrency)

	aliceMetrics, err := GetDashboardSummaryMetrics(day1, day2+dashboardSecondsPerDay-1, 0, "alice")
	require.NoError(t, err)
	require.Equal(t, 1.5, aliceMetrics.DailyActiveUsers)
	require.Equal(t, 2, aliceMetrics.PeakConcurrency)

	bobMetrics, err := GetDashboardSummaryMetrics(day1, day2+dashboardSecondsPerDay-1, 2, "")
	require.NoError(t, err)
	require.Equal(t, 0.5, bobMetrics.DailyActiveUsers)
	require.Equal(t, 1, bobMetrics.PeakConcurrency)
}
