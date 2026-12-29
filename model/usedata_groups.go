package model

type GroupQuotaData struct {
	UseGroup  string `json:"use_group" gorm:"column:use_group"`
	CreatedAt int64  `json:"created_at" gorm:"column:created_at"`
	TokenUsed int    `json:"token_used" gorm:"column:token_used"`
	Count     int    `json:"count" gorm:"column:count"`
	Quota     int    `json:"quota" gorm:"column:quota"`
}

func GetAllQuotaDatesByGroup(startTime int64, endTime int64, username string) ([]*GroupQuotaData, error) {
	return getQuotaDataGroupByGroup(startTime, endTime, 0, username)
}

func GetQuotaDatesByGroupForUser(userID int, startTime int64, endTime int64) ([]*GroupQuotaData, error) {
	if userID <= 0 {
		return []*GroupQuotaData{}, nil
	}
	return getQuotaDataGroupByGroup(startTime, endTime, userID, "")
}

func getQuotaDataGroupByGroup(startTime int64, endTime int64, userID int, username string) ([]*GroupQuotaData, error) {
	rows := make([]*GroupQuotaData, 0)
	query := DB.Table("quota_data").
		Select("use_group, created_at, sum(count) as count, sum(quota) as quota, sum(token_used) as token_used").
		Where("created_at >= ? and created_at <= ?", startTime, endTime)
	if userID > 0 {
		query = query.Where("user_id = ?", userID)
	}
	if username != "" {
		query = query.Where("username = ?", username)
	}
	if err := query.Group("use_group, created_at").Find(&rows).Error; err != nil {
		return nil, err
	}
	return rows, nil
}

