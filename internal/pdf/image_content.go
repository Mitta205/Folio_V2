package pdf

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
)

type imageToken struct {
	start, end int
	value      string
}

func imageSpace(c byte) bool     { return strings.IndexByte("\x00\t\n\f\r ", c) >= 0 }
func imageDelimiter(c byte) bool { return imageSpace(c) || strings.IndexByte("()<>[]{}/%", c) >= 0 }

func nextImageToken(ctx context.Context, data string, offset int) (imageToken, error) {
	for offset < len(data) {
		if imageSpace(data[offset]) {
			offset++
			continue
		}
		if data[offset] != '%' {
			break
		}
		end := strings.IndexAny(data[offset:], "\r\n")
		if end < 0 {
			return imageToken{start: len(data), end: len(data)}, nil
		}
		offset += end + 1
	}
	if offset == len(data) {
		return imageToken{start: offset, end: offset}, nil
	}
	if strings.IndexByte("([<", data[offset]) >= 0 {
		rest := data[offset:]
		if _, err := model.ParseObject(ctx, &rest, 0, 64); err != nil {
			return imageToken{}, fmt.Errorf("read PDF content operand: %w", err)
		}
		if len(data)-len(rest) <= offset {
			return imageToken{}, fmt.Errorf("empty PDF content operand")
		}
		return imageToken{start: offset, end: len(data) - len(rest), value: "operand"}, nil
	}
	end := offset + 1
	for end < len(data) && !imageDelimiter(data[end]) {
		end++
	}
	return imageToken{start: offset, end: end, value: data[offset:end]}, nil
}

func readInlineImage(ctx context.Context, data string, offset int) (int, error) {
	entries := make(map[string]string)
	for offset < len(data) {
		key, err := nextImageToken(ctx, data, offset)
		if err != nil {
			return 0, err
		}
		if key.value == "ID" && key.end < len(data) && imageSpace(data[key.end]) {
			start := key.end + 1
			if data[key.end] == '\r' && start < len(data) && data[start] == '\n' {
				start++
			}
			return inlineImageEnd(data, start, entries)
		}
		if !strings.HasPrefix(key.value, "/") {
			break
		}
		value, err := nextImageToken(ctx, data, key.end)
		if err != nil {
			return 0, err
		}
		entries[key.value] = data[value.start:value.end]
		offset = value.end
	}
	return 0, fmt.Errorf("inline PDF image has no ID operator")
}

func inlineImageEnd(data string, start int, entries map[string]string) (int, error) {
	get := func(short, long string) string {
		if value := entries[short]; value != "" {
			return value
		}
		return entries[long]
	}
	length := inlineImageInteger(get("/L", "/Length"))
	filter := strings.TrimLeft(get("/F", "/Filter"), "[ \t\r\n")
	if length <= 0 && filter == "" {
		width := inlineImageInteger(get("/W", "/Width"))
		height := inlineImageInteger(get("/H", "/Height"))
		bits := inlineImageInteger(get("/BPC", "/BitsPerComponent"))
		channels := map[string]int{"": 1, "/G": 1, "/DeviceGray": 1, "/RGB": 3, "/DeviceRGB": 3, "/CMYK": 4, "/DeviceCMYK": 4}[get("/CS", "/ColorSpace")]
		if get("/IM", "/ImageMask") == "true" {
			bits = 1
		}
		if width > 0 && height > 0 && width <= 1<<20 && height <= 1<<20 && bits > 0 && bits <= 16 && channels > 0 {
			length = (width*bits*channels + 7) / 8 * height
		}
	}
	if length > 0 && length <= len(data)-start {
		end := start + length
		for end < len(data) && imageSpace(data[end]) {
			end++
		}
		if inlineEndAt(data, end) {
			return end + 2, nil
		}
	}
	for _, encoded := range []struct{ short, long, end string }{{"/A85", "/ASCII85Decode", "~>"}, {"/AHx", "/ASCIIHexDecode", ">"}, {"/DCT", "/DCTDecode", "\xff\xd9"}} {
		if strings.HasPrefix(filter, encoded.short) || strings.HasPrefix(filter, encoded.long) {
			if end := strings.Index(data[start:], encoded.end); end >= 0 {
				start += end + len(encoded.end)
			}
			break
		}
	}
	for i := start; i+1 < len(data); i++ {
		if i > 0 && imageSpace(data[i-1]) && inlineEndAt(data, i) {
			return i + 2, nil
		}
	}
	return 0, fmt.Errorf("inline PDF image has no EI operator")
}

func inlineEndAt(data string, i int) bool {
	return strings.HasPrefix(data[i:], "EI") && (i+2 == len(data) || imageDelimiter(data[i+2]))
}

func inlineImageInteger(value string) int {
	number, err := strconv.Atoi(value)
	if err != nil {
		return 0
	}
	return number
}
