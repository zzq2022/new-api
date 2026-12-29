package model

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// QuotaData 柱状图数据
type QuotaData struct {
	Id                  int    `json:"id"`
	UserID              int    `json:"user_id" gorm:"index"`
	Username            string `json:"username" gorm:"index:idx_qdt_model_user_name,priority:2;size:64;default:''"`
	ModelName           string `json:"model_name" gorm:"index:idx_qdt_model_user_name,priority:1;size:64;default:''"`
	CreatedAt           int64  `json:"created_at" gorm:"bigint;index:idx_qdt_created_at,priority:2"`
	UseGroup            string `json:"use_group" gorm:"index;size:64;default:''"`
	TokenID             int    `json:"token_id" gorm:"index;default:0"`
	ChannelID           int    `json:"channel_id" gorm:"index;default:0"`
	NodeName            string `json:"node_name" gorm:"index;size:64;default:''"`
	TokenUsed           int    `json:"token_used" gorm:"default:0"`
	Count               int    `json:"count" gorm:"default:0"`
	Quota               int    `json:"quota" gorm:"default:0"`
	CacheReadTokens     int64  `json:"cache_read_tokens" gorm:"default:0"`
	CacheCreationTokens int64  `json:"cache_creation_tokens" gorm:"default:0"`
}

type QuotaDataLogParams struct {
	UserID              int
	Username            string
	ModelName           string
	Quota               int
	CreatedAt           int64
	TokenUsed           int
	CacheReadTokens     int64
	CacheCreationTokens int64
	UseGroup            string
	TokenID             int
	ChannelID           int
	NodeName            string
}

func UpdateQuotaData() {
	for {
		if common.DataExportEnabled {
			common.SysLog(common.LogText("updating dashboard data..."))
			SaveQuotaDataCache()
		}
		time.Sleep(time.Duration(common.DataExportInterval) * time.Minute)
	}
}

var CacheQuotaData = make(map[string]*QuotaData)
var CacheQuotaDataLock = sync.Mutex{}

func logQuotaDataCache(quotaData *QuotaData) {
	key := fmt.Sprintf("%d\x00%s\x00%s\x00%d\x00%s\x00%d\x00%d\x00%s",
		quotaData.UserID,
		quotaData.Username,
		quotaData.ModelName,
		quotaData.CreatedAt,
		quotaData.UseGroup,
		quotaData.TokenID,
		quotaData.ChannelID,
		quotaData.NodeName,
	)
	count := quotaData.Count
	quota := quotaData.Quota
	tokenUsed := quotaData.TokenUsed
	cachedQuotaData, ok := CacheQuotaData[key]
	if ok {
		cachedQuotaData.Count += count
		cachedQuotaData.Quota += quota
		cachedQuotaData.TokenUsed += tokenUsed
		cachedQuotaData.CacheReadTokens += quotaData.CacheReadTokens
		cachedQuotaData.CacheCreationTokens += quotaData.CacheCreationTokens
		quotaData = cachedQuotaData
	}
	CacheQuotaData[key] = quotaData
}

func LogQuotaData(params QuotaDataLogParams) {
	// 只精确到小时
	createdAt := params.CreatedAt - (params.CreatedAt % 3600)
	quotaData := &QuotaData{
		UserID:              params.UserID,
		Username:            params.Username,
		ModelName:           params.ModelName,
		CreatedAt:           createdAt,
		UseGroup:            params.UseGroup,
		TokenID:             params.TokenID,
		ChannelID:           params.ChannelID,
		NodeName:            params.NodeName,
		Count:               1,
		Quota:               params.Quota,
		TokenUsed:           params.TokenUsed,
		CacheReadTokens:     max(0, params.CacheReadTokens),
		CacheCreationTokens: max(0, params.CacheCreationTokens),
	}

	CacheQuotaDataLock.Lock()
	defer CacheQuotaDataLock.Unlock()
	logQuotaDataCache(quotaData)
}

func SaveQuotaDataCache() {
	CacheQuotaDataLock.Lock()
	defer CacheQuotaDataLock.Unlock()
	size := len(CacheQuotaData)
	// 如果缓存中有数据，就保存到数据库中
	// 1. 先查询数据库中是否有数据
	// 2. 如果有数据，就更新数据
	// 3. 如果没有数据，就插入数据
	for _, quotaData := range CacheQuotaData {
		quotaDataDB := &QuotaData{}
		DB.Table("quota_data").
			Where("user_id = ? and username = ? and model_name = ? and created_at = ? and use_group = ? and token_id = ? and channel_id = ? and node_name = ?",
				quotaData.UserID, quotaData.Username, quotaData.ModelName, quotaData.CreatedAt, quotaData.UseGroup, quotaData.TokenID, quotaData.ChannelID, quotaData.NodeName).
			First(quotaDataDB)
		if quotaDataDB.Id > 0 {
			//quotaDataDB.Count += quotaData.Count
			//quotaDataDB.Quota += quotaData.Quota
			//DB.Table("quota_data").Save(quotaDataDB)
			increaseQuotaData(quotaData)
		} else {
			DB.Table("quota_data").Create(quotaData)
		}
	}
	CacheQuotaData = make(map[string]*QuotaData)
	common.SysLog(common.LogText("saved dashboard data, %d records", size))
}

func increaseQuotaData(quotaData *QuotaData) {
	err := DB.Table("quota_data").
		Where("user_id = ? and username = ? and model_name = ? and created_at = ? and use_group = ? and token_id = ? and channel_id = ? and node_name = ?",
			quotaData.UserID, quotaData.Username, quotaData.ModelName, quotaData.CreatedAt, quotaData.UseGroup, quotaData.TokenID, quotaData.ChannelID, quotaData.NodeName).
		Updates(map[string]any{
			"count":                 gorm.Expr("count + ?", quotaData.Count),
			"quota":                 gorm.Expr("quota + ?", quotaData.Quota),
			"token_used":            gorm.Expr("token_used + ?", quotaData.TokenUsed),
			"cache_read_tokens":     gorm.Expr("cache_read_tokens + ?", quotaData.CacheReadTokens),
			"cache_creation_tokens": gorm.Expr("cache_creation_tokens + ?", quotaData.CacheCreationTokens),
		}).Error
	if err != nil {
		common.SysLog(common.LogText("increaseQuotaData error: %s", err))
	}
}

func firstNonEmptyFilter(values []string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func GetQuotaDataByUsername(username string, startTime int64, endTime int64, groupName ...string) (quotaData []*QuotaData, err error) {
	var quotaDatas []*QuotaData
	query := DB.Table("quota_data").
		Select("user_id, username, model_name, created_at, sum(count) as count, sum(quota) as quota, sum(token_used) as token_used, sum(cache_read_tokens) as cache_read_tokens, sum(cache_creation_tokens) as cache_creation_tokens").
		Where("username = ? and created_at >= ? and created_at <= ?", username, startTime, endTime)
	if g := firstNonEmptyFilter(groupName); g != "" {
		query = query.Where("use_group = ?", g)
	}
	err = query.Group("user_id, username, model_name, created_at").Find(&quotaDatas).Error
	return quotaDatas, err
}

func GetQuotaDataByUserId(userId int, startTime int64, endTime int64, groupName ...string) (quotaData []*QuotaData, err error) {
	var quotaDatas []*QuotaData
	query := DB.Table("quota_data").
		Select("user_id, username, model_name, created_at, sum(count) as count, sum(quota) as quota, sum(token_used) as token_used, sum(cache_read_tokens) as cache_read_tokens, sum(cache_creation_tokens) as cache_creation_tokens").
		Where("user_id = ? and created_at >= ? and created_at <= ?", userId, startTime, endTime)
	if g := firstNonEmptyFilter(groupName); g != "" {
		query = query.Where("use_group = ?", g)
	}
	err = query.Group("user_id, username, model_name, created_at").Find(&quotaDatas).Error
	return quotaDatas, err
}

func GetQuotaDataGroupByUser(startTime int64, endTime int64) (quotaData []*QuotaData, err error) {
	var quotaDatas []*QuotaData
	err = DB.Table("quota_data").
		Select("username, created_at, sum(count) as count, sum(quota) as quota, sum(token_used) as token_used, sum(cache_read_tokens) as cache_read_tokens, sum(cache_creation_tokens) as cache_creation_tokens").
		Where("created_at >= ? and created_at <= ?", startTime, endTime).
		Group("username, created_at").
		Find(&quotaDatas).Error
	return quotaDatas, err
}

func GetAllQuotaDates(startTime int64, endTime int64, username string, groupName ...string) (quotaData []*QuotaData, err error) {
	if username != "" {
		return GetQuotaDataByUsername(username, startTime, endTime, groupName...)
	}
	var quotaDatas []*QuotaData
	query := DB.Table("quota_data").
		Select("model_name, sum(count) as count, sum(quota) as quota, sum(token_used) as token_used, sum(cache_read_tokens) as cache_read_tokens, sum(cache_creation_tokens) as cache_creation_tokens, created_at").
		Where("created_at >= ? and created_at <= ?", startTime, endTime)
	if g := firstNonEmptyFilter(groupName); g != "" {
		query = query.Where("use_group = ?", g)
	}
	err = query.Group("model_name, created_at").Find(&quotaDatas).Error
	return quotaDatas, err
}

const dashboardSecondsPerDay = 24 * 60 * 60

type DashboardSummaryMetrics struct {
	DailyActiveUsers float64 `json:"daily_active_users"`
	PeakConcurrency  int     `json:"peak_concurrency"`
}

func GetDashboardSummaryMetrics(startTime int64, endTime int64, userId int, username string, groupName ...string) (*DashboardSummaryMetrics, error) {
	days := max(1, int(math.Ceil(float64(max(int64(0), endTime-startTime))/float64(dashboardSecondsPerDay))))
	targetGroup := firstNonEmptyFilter(groupName)

	type activeTokenRow struct {
		TokenID   int   `gorm:"column:token_id"`
		CreatedAt int64 `gorm:"column:created_at"`
	}
	quotaQuery := DB.Table("quota_data").
		Select("DISTINCT token_id, created_at").
		Where("created_at >= ? and created_at <= ? and token_id > 0", startTime, endTime)
	if userId > 0 {
		quotaQuery = quotaQuery.Where("user_id = ?", userId)
	} else if username != "" {
		quotaQuery = quotaQuery.Where("username = ?", username)
	}
	if targetGroup != "" {
		quotaQuery = quotaQuery.Where("use_group = ?", targetGroup)
	}
	var activeRows []activeTokenRow
	if err := quotaQuery.Find(&activeRows).Error; err != nil {
		return nil, err
	}

	tokenIDSet := make(map[int]struct{}, len(activeRows))
	tokenIDs := make([]int, 0, len(activeRows))
	for _, row := range activeRows {
		if _, exists := tokenIDSet[row.TokenID]; exists {
			continue
		}
		tokenIDSet[row.TokenID] = struct{}{}
		tokenIDs = append(tokenIDs, row.TokenID)
	}

	virtualUserByTokenID := make(map[int]string, len(tokenIDs))
	if len(tokenIDs) > 0 {
		type tokenNameRow struct {
			Id         int    `gorm:"column:id"`
			ApikeyName string `gorm:"column:apikey_name"`
			Name       string `gorm:"column:name"`
		}
		var tokenRows []tokenNameRow
		if err := DB.Unscoped().Table("tokens").
			Select("id, apikey_name, name").
			Where("id IN ?", tokenIDs).
			Find(&tokenRows).Error; err != nil {
			return nil, err
		}
		for _, tok := range tokenRows {
			if name := strings.TrimSpace(tok.ApikeyName); name != "" {
				virtualUserByTokenID[tok.Id] = name
			} else if name := strings.TrimSpace(tok.Name); name != "" {
				virtualUserByTokenID[tok.Id] = name
			}
		}
	}

	usersByDay := make(map[string]map[string]struct{})
	for _, row := range activeRows {
		virtualUser := virtualUserByTokenID[row.TokenID]
		if virtualUser == "" {
			virtualUser = fmt.Sprintf("token:%d", row.TokenID)
		}
		dayKey := time.Unix(row.CreatedAt, 0).Format("2006-01-02")
		dayUsers, ok := usersByDay[dayKey]
		if !ok {
			dayUsers = make(map[string]struct{})
			usersByDay[dayKey] = dayUsers
		}
		dayUsers[virtualUser] = struct{}{}
	}
	totalDailyUsers := 0
	for _, dayUsers := range usersByDay {
		totalDailyUsers += len(dayUsers)
	}
	dailyActiveUsers := math.Round(float64(totalDailyUsers)/float64(days)*10) / 10

	type logSpanRow struct {
		CreatedAt int64 `gorm:"column:created_at"`
		UseTime   int   `gorm:"column:use_time"`
	}
	logDB := LOG_DB
	if logDB == nil {
		logDB = DB
	}
	logQuery := logDB.Table("logs").
		Select("created_at, use_time").
		Where("type = ? and created_at >= ? and created_at <= ?", LogTypeConsume, startTime, endTime)
	if userId > 0 {
		logQuery = logQuery.Where("user_id = ?", userId)
	} else if username != "" {
		logQuery = logQuery.Where("username = ?", username)
	}
	if targetGroup != "" {
		logQuery = logQuery.Where(logGroupCol+" = ?", targetGroup)
	}
	var logSpans []logSpanRow
	if err := logQuery.Find(&logSpans).Error; err != nil {
		return nil, err
	}

	type concurrencyEvent struct {
		ts    int64
		delta int
	}
	events := make([]concurrencyEvent, 0, len(logSpans)*2)
	for _, span := range logSpans {
		duration := max(1, span.UseTime)
		events = append(events,
			concurrencyEvent{ts: span.CreatedAt - int64(duration), delta: 1},
			concurrencyEvent{ts: span.CreatedAt, delta: -1},
		)
	}
	slices.SortFunc(events, func(a, b concurrencyEvent) int {
		if c := cmp.Compare(a.ts, b.ts); c != 0 {
			return c
		}
		return cmp.Compare(b.delta, a.delta)
	})

	currentConcurrency := 0
	peakConcurrency := 0
	for _, ev := range events {
		currentConcurrency += ev.delta
		if currentConcurrency > peakConcurrency {
			peakConcurrency = currentConcurrency
		}
	}

	return &DashboardSummaryMetrics{
		DailyActiveUsers: dailyActiveUsers,
		PeakConcurrency:  peakConcurrency,
	}, nil
}
