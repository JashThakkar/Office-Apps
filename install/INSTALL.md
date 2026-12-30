# Install Ledger and Draft

**Ledger** is for spreadsheets, **Draft** is for documents. They work on 64-bit Windows 10 and 11, without Office and without internet once installed.

## Easiest way

1. Download [Ledger](https://github.com/JashThakkar/Office-Apps/releases/latest/download/Ledger-Setup.exe) and [Draft](https://github.com/JashThakkar/Office-Apps/releases/latest/download/Draft-Setup.exe).
2. Double-click each one. It installs and opens by itself, and adds a desktop icon.

If Windows says "Windows protected your PC", click **More info**, then **Run anyway**. It says that because the apps aren't signed.

## One command

Paste this into PowerShell to download and install both:

```powershell
foreach ($n in 'Ledger', 'Draft') { $f = "$env:TEMP\$n-Setup.exe"; curl.exe -fL -o $f "https://github.com/JashThakkar/Office-Apps/releases/latest/download/$n-Setup.exe"; if ($LASTEXITCODE -eq 0) { Start-Process $f '/S' -Wait } }
```

## Without internet

Copy the two setup files to a USB stick and double-click them on the other PC.

## Update

Install the newer version the same way. Your documents and settings stay.

## Remove

Windows **Settings > Apps > Installed apps**, then uninstall Ledger or Draft. Your documents stay.
