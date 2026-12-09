package app

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"Folio_V2/internal/domain"
	"Folio_V2/internal/pdf"
	"Folio_V2/internal/storage"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) FontLibrary() ([]domain.FontPreview, error) {
	assets, err := a.store.LoadFonts()
	if err != nil {
		return nil, err
	}
	result := make([]domain.FontPreview, 0, len(assets))
	for _, asset := range assets {
		result = append(result, fontPreview(asset))
	}
	return result, nil
}

func fontPreview(asset domain.FontAsset) domain.FontPreview {
	return domain.FontPreview{Font: asset.StudioFont, Data: base64.StdEncoding.EncodeToString(asset.Data)}
}

func (a *App) FontAudit(preview string) ([]domain.FontAuditEntry, error) {
	assets, err := a.store.LoadFonts()
	if err != nil {
		return nil, err
	}
	installed := make([]domain.StudioFont, len(assets))
	for i, asset := range assets {
		installed[i] = asset.StudioFont
	}
	return a.pdf.AuditDocumentFonts(a.lifetime, preview, installed)
}

func (a *App) FontCharacters() string { return pdf.ForgeCharacters }

func (a *App) OpenFontDemo() (*domain.DocumentView, error) {
	return a.openDocument(func() (*domain.StudioDocument, error) { return a.pdf.OpenFontDemo(a.lifetime) })
}

func (a *App) ExtractFontGlyphs(preview, family string) (domain.HybridFontFamily, error) {
	extracted, err := a.pdf.ExtractDocumentGlyphs(a.lifetime, preview, family)
	if err != nil {
		return extracted, err
	}
	return pdf.FillStandardGlyphs(extracted)
}

func (a *App) ReopenFontFamily(family string) (domain.HybridFontFamily, error) {
	assets, err := a.store.LoadFonts()
	if err != nil {
		return domain.HybridFontFamily{}, err
	}
	return pdf.InspectInstalledFamily(a.lifetime, family, assets)
}

func (a *App) DeriveRegularFont(family domain.HybridFontFamily) (domain.HybridFontFamily, error) {
	return pdf.DeriveRegular(family)
}

func (a *App) PreviewHybridFont(family domain.HybridFontFamily, style string, thickness float64) (domain.FontPreview, error) {
	asset, err := pdf.CompileHybrid(a.lifetime, family, domain.FontStyle(style), thickness)
	return fontPreview(asset), err
}

func (a *App) SaveHybridFont(family domain.HybridFontFamily, thickness float64, aliases []string) error {
	assets, err := a.compileFamily(family, thickness, aliases)
	if err != nil {
		return err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	_, err = a.store.SaveFonts(assets)
	return err
}

func (a *App) compileFamily(family domain.HybridFontFamily, thickness float64, aliases []string) ([]domain.FontAsset, error) {
	assets := make([]domain.FontAsset, 0, 4)
	for _, style := range []domain.FontStyle{domain.FontRegular, domain.FontBold, domain.FontItalic, domain.FontBoldItalic} {
		asset, err := pdf.CompileHybrid(a.lifetime, family, style, thickness)
		if err != nil {
			return nil, err
		}
		asset.Aliases = aliases
		assets = append(assets, asset)
	}
	return assets, nil
}

func (a *App) UploadStudioFont(aliases []string) (bool, error) {
	select {
	case <-a.ready:
	case <-a.lifetime.Done():
		return false, a.lifetime.Err()
	}
	path, err := runtime.OpenFileDialog(a.wailsCtx, runtime.OpenDialogOptions{
		Title: "Upload Studio font", Filters: []runtime.FileFilter{{DisplayName: "OpenType and TrueType fonts (*.otf, *.ttf)", Pattern: "*.otf;*.ttf"}},
	})
	if err != nil || path == "" {
		return false, err
	}
	file, err := os.Open(path)
	if err != nil {
		return false, fmt.Errorf("open font file: %w", err)
	}
	data, readErr := io.ReadAll(io.LimitReader(file, (24<<20)+1))
	if err := errors.Join(readErr, file.Close()); err != nil {
		return false, fmt.Errorf("read font file: %w", err)
	}
	asset, err := pdf.InspectFontFile(data, filepath.Ext(path), aliases)
	if err != nil {
		return false, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	_, err = a.store.SaveFonts([]domain.FontAsset{asset})
	return err == nil, err
}

func (a *App) RemoveStudioFont(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.store.RemoveFont(id)
}

func (a *App) DownloadHybridFont(family domain.HybridFontFamily, style string, thickness float64, all bool) (bool, error) {
	if !all {
		asset, err := pdf.CompileHybrid(a.lifetime, family, domain.FontStyle(style), thickness)
		if err != nil {
			return false, err
		}
		return a.saveFontDownload(asset.Name+".otf", asset.Data)
	}
	assets, err := a.compileFamily(family, thickness, nil)
	if err != nil {
		return false, err
	}
	return a.downloadFontArchive(family.Family, assets)
}

func (a *App) DownloadStudioFont(family, id string) (bool, error) {
	assets, err := a.store.LoadFonts()
	if err != nil {
		return false, err
	}
	var selected []domain.FontAsset
	for _, asset := range assets {
		if id != "" && asset.ID == id {
			return a.saveFontDownload(asset.Name+"."+asset.Format, asset.Data)
		}
		if asset.Family == family {
			selected = append(selected, asset)
		}
	}
	if id != "" || len(selected) == 0 {
		return false, fmt.Errorf("saved font is unavailable")
	}
	return a.downloadFontArchive(family, selected)
}

func (a *App) downloadFontArchive(family string, assets []domain.FontAsset) (bool, error) {
	var data bytes.Buffer
	writer := zip.NewWriter(&data)
	var err error
	for _, asset := range assets {
		var entry io.Writer
		entry, err = writer.Create(safeName(asset.Name) + "." + asset.Format)
		if err != nil {
			break
		}
		if _, err = entry.Write(asset.Data); err != nil {
			break
		}
	}
	if err := errors.Join(err, writer.Close()); err != nil {
		return false, fmt.Errorf("archive Studio font family: %w", err)
	}
	return a.saveFontDownload(safeName(family)+".zip", data.Bytes())
}

func (a *App) saveFontDownload(name string, data []byte) (bool, error) {
	select {
	case <-a.ready:
	case <-a.lifetime.Done():
		return false, a.lifetime.Err()
	}
	path, err := runtime.SaveFileDialog(a.wailsCtx, runtime.SaveDialogOptions{
		Title: "Download Studio font", DefaultFilename: safeName(name),
	})
	if err != nil || path == "" {
		return false, err
	}
	if err := storage.WriteFile(path, data); err != nil {
		return false, err
	}
	return true, nil
}
