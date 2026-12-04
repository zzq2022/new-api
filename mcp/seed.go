/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
package mcp

import (
	"github.com/QuantumNous/new-api/model"
)

// SeedBuiltinPresets 检查并初始化默认 MCP 角色
func SeedBuiltinPresets() error {
	if model.DB == nil {
		return nil
	}

	// Existing role memberships are administrator settings and survive startup.
	// 1. 初始化默认金融投研工具包
	var financeRole MCPRole
	if err := model.DB.Where("name = ?", "finance_suite").First(&financeRole).Error; err != nil {
		_ = model.DB.Create(&MCPRole{
			Name:        "finance_suite",
			DisplayName: "金融投研工具包",
			Description: "包含同花顺 iFinD、财汇数据与聚源金融的全面金融数据能力",
			MCPServers:  "[]",
			IsDefault:   true,
		}).Error
	}

	// 2. 初始化默认联网搜索工具包
	var searchRole MCPRole
	if err := model.DB.Where("name = ?", "search_suite").First(&searchRole).Error; err != nil {
		_ = model.DB.Create(&MCPRole{
			Name:        "search_suite",
			DisplayName: "联网搜索工具包",
			Description: "包含 AnySearch 高质量实时互联网聚合搜索服务",
			MCPServers:  "[]",
			IsDefault:   true,
		}).Error
	}

	return nil
}
