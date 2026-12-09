//go:build !windows

package updater

import "errors"

func startInstaller(installer) error {
	return errors.New("automatic installation is only available on Windows")
}
