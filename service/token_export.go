package service

import (
	"bytes"
	"fmt"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/xuri/excelize/v2"
)

const (
	TokenExportSheetName  = "API密钥清单"
	tokenExportRowHeight  = 22
	tokenExportTimeFormat = "2006-01-02 15:04:05"
)

func formatTokenExportStatus(status int) string {
	switch status {
	case common.TokenStatusEnabled:
		return "已启用"
	case common.TokenStatusDisabled:
		return "已禁用"
	case common.TokenStatusExpired:
		return "已过期"
	case common.TokenStatusExhausted:
		return "已耗尽"
	default:
		return fmt.Sprintf("未知(%d)", status)
	}
}

func formatTokenExportQuota(quota int) string {
	if common.QuotaPerUnit <= 0 {
		return fmt.Sprintf("%d", quota)
	}
	return fmt.Sprintf("%.4f", float64(quota)/common.QuotaPerUnit)
}

func formatTokenExportTimestamp(ts int64, emptyLabel string) string {
	if ts <= 0 {
		return emptyLabel
	}
	return time.Unix(ts, 0).Format(tokenExportTimeFormat)
}

// BuildTokensExcel generates a single-sheet Excel workbook for API key statistics.
// Keys are always masked to avoid leaking plaintext credentials in bulk exports.
func BuildTokensExcel(tokens []*model.Token) (*bytes.Buffer, error) {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()

	defaultSheet := f.GetSheetName(0)
	if err := f.SetSheetName(defaultSheet, TokenExportSheetName); err != nil {
		return nil, err
	}

	headerStyle, err := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "#FFFFFF", Size: 11},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#1F4E78"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border: []excelize.Border{
			{Type: "left", Color: "#D9D9D9", Style: 1},
			{Type: "top", Color: "#D9D9D9", Style: 1},
			{Type: "right", Color: "#D9D9D9", Style: 1},
			{Type: "bottom", Color: "#D9D9D9", Style: 1},
		},
	})
	if err != nil {
		return nil, err
	}

	cellStyle, err := f.NewStyle(&excelize.Style{
		Alignment: &excelize.Alignment{Vertical: "center", WrapText: true},
		Border: []excelize.Border{
			{Type: "left", Color: "#E5E7EB", Style: 1},
			{Type: "top", Color: "#E5E7EB", Style: 1},
			{Type: "right", Color: "#E5E7EB", Style: 1},
			{Type: "bottom", Color: "#E5E7EB", Style: 1},
		},
	})
	if err != nil {
		return nil, err
	}

	headers := []string{
		"ID",
		"密钥名称",
		"名称",
		"状态",
		"API密钥（脱敏）",
		"分组",
		"额度($)",
		"已用额度($)",
		"模型限制",
		"IP限制",
		"创建时间",
		"最后使用时间",
		"过期时间",
	}

	for colIdx, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(colIdx+1, 1)
		_ = f.SetCellValue(TokenExportSheetName, cell, h)
		_ = f.SetCellStyle(TokenExportSheetName, cell, cell, headerStyle)
	}
	_ = f.SetRowHeight(TokenExportSheetName, 1, 26)

	for idx, tok := range tokens {
		if tok == nil {
			continue
		}
		rowNum := idx + 2
		groupText := strings.TrimSpace(tok.Group)
		if groupText == "" {
			groupText = "跟随用户"
		}
		quotaText := "无限制"
		if !tok.UnlimitedQuota {
			quotaText = formatTokenExportQuota(tok.RemainQuota)
		}
		modelLimits := "无限制"
		if tok.ModelLimitsEnabled && strings.TrimSpace(tok.ModelLimits) != "" {
			modelLimits = strings.TrimSpace(tok.ModelLimits)
		}
		ipLimits := "无限制"
		if tok.AllowIps != nil && strings.TrimSpace(*tok.AllowIps) != "" {
			ipLimits = strings.ReplaceAll(strings.TrimSpace(*tok.AllowIps), "\n", ", ")
		}
		expiredText := "永不过期"
		if tok.ExpiredTime > 0 {
			expiredText = formatTokenExportTimestamp(tok.ExpiredTime, "永不过期")
		}

		vals := []any{
			tok.Id,
			strings.TrimSpace(tok.ApikeyName),
			strings.TrimSpace(tok.Name),
			formatTokenExportStatus(tok.Status),
			"sk-" + tok.GetMaskedKey(),
			groupText,
			quotaText,
			formatTokenExportQuota(tok.UsedQuota),
			modelLimits,
			ipLimits,
			formatTokenExportTimestamp(tok.CreatedTime, "-"),
			formatTokenExportTimestamp(tok.AccessedTime, "未使用"),
			expiredText,
		}
		for colIdx, val := range vals {
			cell, _ := excelize.CoordinatesToCellName(colIdx+1, rowNum)
			_ = f.SetCellValue(TokenExportSheetName, cell, val)
			_ = f.SetCellStyle(TokenExportSheetName, cell, cell, cellStyle)
		}
		_ = f.SetRowHeight(TokenExportSheetName, rowNum, tokenExportRowHeight)
	}

	colWidths := map[string]float64{
		"A": 10, "B": 22, "C": 30, "D": 12, "E": 26,
		"F": 18, "G": 14, "H": 14, "I": 24, "J": 22,
		"K": 22, "L": 22, "M": 22,
	}
	for col, width := range colWidths {
		_ = f.SetColWidth(TokenExportSheetName, col, col, width)
	}

	_ = f.SetPanes(TokenExportSheetName, &excelize.Panes{
		Freeze:      true,
		YSplit:      1,
		TopLeftCell: "A2",
		ActivePane:  "bottomLeft",
	})
	f.SetActiveSheet(0)

	buf := new(bytes.Buffer)
	if err := f.Write(buf); err != nil {
		return nil, err
	}
	return buf, nil
}

