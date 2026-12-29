package model

import "slices"

type KeyQuotaData struct {
	TokenID    int    `json:"token_id" gorm:"column:token_id"`
	ApikeyName string `json:"apikey_name,omitempty" gorm:"-"`
	TokenName  string `json:"token_name,omitempty" gorm:"-"`
	CreatedAt  int64  `json:"created_at" gorm:"column:created_at"`
	TokenUsed  int    `json:"token_used" gorm:"column:token_used"`
	Count      int    `json:"count" gorm:"column:count"`
	Quota      int    `json:"quota" gorm:"column:quota"`
}

func GetAllQuotaDatesByKey(startTime int64, endTime int64, username string, groupName ...string) ([]*KeyQuotaData, error) {
	return getQuotaDataGroupByKey(startTime, endTime, 0, username, firstNonEmptyFilter(groupName))
}

func GetQuotaDatesByKeyForUser(userID int, startTime int64, endTime int64, groupName ...string) ([]*KeyQuotaData, error) {
	if userID <= 0 {
		return []*KeyQuotaData{}, nil
	}
	return getQuotaDataGroupByKey(startTime, endTime, userID, "", firstNonEmptyFilter(groupName))
}

func getQuotaDataGroupByKey(startTime int64, endTime int64, userID int, username string, groupName string) ([]*KeyQuotaData, error) {
	rows := make([]*KeyQuotaData, 0)
	query := DB.Table("quota_data").
		Select("token_id, created_at, sum(count) as count, sum(quota) as quota, sum(token_used) as token_used").
		Where("created_at >= ? and created_at <= ?", startTime, endTime)
	if userID > 0 {
		query = query.Where("user_id = ?", userID)
	}
	if username != "" {
		query = query.Where("username = ?", username)
	}
	if groupName != "" {
		query = query.Where("use_group = ?", groupName)
	}
	if err := query.Group("token_id, created_at").Find(&rows).Error; err != nil {
		return nil, err
	}
	return rows, fillKeyTokenNames(rows)
}

func fillKeyTokenNames(rows []*KeyQuotaData) error {
	tokenIDSet := make(map[int]struct{})
	tokenIDs := make([]int, 0)
	for _, row := range rows {
		if row.TokenID <= 0 {
			continue
		}
		if _, ok := tokenIDSet[row.TokenID]; ok {
			continue
		}
		tokenIDSet[row.TokenID] = struct{}{}
		tokenIDs = append(tokenIDs, row.TokenID)
	}
	if len(tokenIDs) == 0 {
		return nil
	}

	type tokenNameRow struct {
		Id         int    `gorm:"column:id"`
		ApikeyName string `gorm:"column:apikey_name"`
		Name       string `gorm:"column:name"`
	}
	byID := make(map[int]tokenNameRow, len(tokenIDs))
	for chunk := range slices.Chunk(tokenIDs, 500) {
		var tokens []tokenNameRow
		if err := DB.Unscoped().Model(&Token{}).Select("id, apikey_name, name").Where("id IN ?", chunk).Find(&tokens).Error; err != nil {
			return err
		}
		for _, token := range tokens {
			byID[token.Id] = token
		}
	}
	for _, row := range rows {
		if token, ok := byID[row.TokenID]; ok {
			row.ApikeyName = token.ApikeyName
			row.TokenName = token.Name
		}
	}
	return nil
}
