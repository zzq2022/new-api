package model

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestTokenAutoGroupsRoundTripThroughRedisHashCache(t *testing.T) {
	useUserCacheMiniRedis(t)
	token := Token{
		Id:         42,
		UserId:     7,
		Key:        "token-auto-groups-cache-key",
		Name:       "auto-cache",
		Group:      "auto",
		AutoGroups: `["vip","default"]`,
	}

	require.NoError(t, cacheSetTokenForTest(token))
	cached, err := cacheGetTokenByKey(token.Key)
	require.NoError(t, err)
	assert.Equal(t, token.AutoGroups, cached.AutoGroups)
	groups, err := cached.GetAutoGroups()
	require.NoError(t, err)
	assert.Equal(t, []string{"vip", "default"}, groups)
}

func TestTokenAllowUserQuotaQueryRoundTripsThroughRedisHashCache(t *testing.T) {
	server := useUserCacheMiniRedis(t)
	token := Token{Id: 43, UserId: 7, Key: "token-user-quota-cache-key", Name: "user-quota-cache", AllowUserQuotaQuery: true}

	initialized, err := cacheInitToken(token)
	require.NoError(t, err)
	require.Equal(t, 1, initialized)
	cached, err := cacheGetTokenByKey(token.Key)
	require.NoError(t, err)
	assert.True(t, cached.AllowUserQuotaQuery)
	assert.Positive(t, server.TTL(getTokenCacheKey(token.Key)))
}

func TestTokenUpdateSynchronouslyNarrowsPreheatedAutoGroupsCache(t *testing.T) {
	truncateTables(t)
	useUserCacheMiniRedis(t)
	token := Token{
		UserId:          7,
		Key:             "token-auto-groups-update-cache-key",
		Name:            "auto-cache-update",
		Status:          common.TokenStatusEnabled,
		ExpiredTime:     -1,
		UnlimitedQuota:  true,
		Group:           "auto",
		CrossGroupRetry: true,
		AutoGroups:      `["default","vip"]`,
	}
	require.NoError(t, token.Insert())
	require.NoError(t, cacheSetTokenForTest(token))

	preheated, err := cacheGetTokenByKey(token.Key)
	require.NoError(t, err)
	assert.JSONEq(t, `["default","vip"]`, preheated.AutoGroups)

	require.NoError(t, token.SetAutoGroups([]string{"vip"}))
	require.NoError(t, token.Update())
	// Update 是限制性变更：写库前删除缓存并设置 fence。缓存不再提供旧的
	// 宽分组值，下一次读取必须看到收紧后的分组。
	_, cacheErr := cacheGetTokenByKey(token.Key)
	require.Error(t, cacheErr, "the pre-update cache entry must be invalidated")
	reloaded, err := GetTokenByKey(token.Key, false)
	require.NoError(t, err)
	assert.JSONEq(t, `["vip"]`, reloaded.AutoGroups)
}

// cacheSetTokenForTest 以测试身份写入完整 token 缓存（含额度字段），
// 模拟“已水合”的缓存状态。
func cacheSetTokenForTest(token Token) error {
	_, err := cacheInitToken(token)
	return err
}

func TestSearchUserTokensSupportsSubstringAndExplicitWildcards(t *testing.T) {
	truncateTables(t)

	seedTokens := []Token{
		{
			UserId:         1,
			Key:            "abc1111xyz",
			ApikeyName:     "张志庆01",
			Name:           "dev_key",
			Group:          "vip",
			Status:         common.TokenStatusEnabled,
			ExpiredTime:    -1,
			UnlimitedQuota: true,
		},
		{
			UserId:         1,
			Key:            "def2222uvw",
			ApikeyName:     "张志庆02",
			Name:           "prod-Key",
			Group:          "",
			Status:         common.TokenStatusEnabled,
			ExpiredTime:    -1,
			UnlimitedQuota: true,
		},
		{
			UserId:         2,
			Key:            "ghi3333rst",
			ApikeyName:     "张他人",
			Name:           "other-user-key",
			Group:          "vip",
			Status:         common.TokenStatusEnabled,
			ExpiredTime:    -1,
			UnlimitedQuota: true,
		},
	}
	for i := range seedTokens {
		require.NoError(t, DB.Create(&seedTokens[i]).Error)
	}

	// Single CJK character and single ASCII character match substring without requiring %
	rows, total, err := SearchUserTokens(1, "张", "", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 2, total)
	require.Len(t, rows, 2)

	rows, total, err = SearchUserTokens(1, "1", "", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 1, total)
	assert.Equal(t, "张志庆01", rows[0].ApikeyName)

	// Case-insensitive match on name & escaped underscore literal match
	rows, total, err = SearchUserTokens(1, "_key", "", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 1, total)
	assert.Equal(t, "dev_key", rows[0].Name)

	rows, total, err = SearchUserTokens(1, "prod-key", "", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 1, total)
	assert.Equal(t, "张志庆02", rows[0].ApikeyName)

	// Partial token search strips optional sk- prefix
	rows, total, err = SearchUserTokens(1, "", "sk-2222", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 1, total)
	assert.Equal(t, "张志庆02", rows[0].ApikeyName)

	// Group filter: named group and follow-user (empty) group
	rows, total, err = SearchUserTokens(1, "", "", "vip", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 1, total)
	assert.Equal(t, "张志庆01", rows[0].ApikeyName)

	rows, total, err = SearchUserTokens(1, "", "", TokenGroupFilterFollowUser, 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 1, total)
	assert.Equal(t, "张志庆02", rows[0].ApikeyName)

	// Explicit % patterns still honor validateLikePattern rules
	rows, total, err = SearchUserTokens(1, "张%", "", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 2, total)
	require.Len(t, rows, 2)

	_, _, err = SearchUserTokens(1, "%%", "", "", 0, 20)
	require.Error(t, err)

	// When token count exceeds MaxUserTokens, implicit search falls back to exact match and explicit % is rejected
	origMax := operation_setting.GetTokenSetting().MaxUserTokens
	operation_setting.GetTokenSetting().MaxUserTokens = 1
	t.Cleanup(func() {
		operation_setting.GetTokenSetting().MaxUserTokens = origMax
	})

	rows, total, err = SearchUserTokens(1, "张", "", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 0, total)
	assert.Empty(t, rows)

	rows, total, err = SearchUserTokens(1, "张志庆01", "", "", 0, 20)
	require.NoError(t, err)
	assert.EqualValues(t, 1, total)
	assert.Len(t, rows, 1)

	_, _, err = SearchUserTokens(1, "%张%", "", "", 0, 20)
	require.Error(t, err)
}
