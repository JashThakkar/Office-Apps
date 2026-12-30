# Install Ledger and Draft on another PC

Works on 64-bit Windows 10 and 11. No Office needed, and the apps work offline once installed.

## Easiest way

1. On the new PC, sign in to GitHub in a browser (this repo is private).
2. Open the [latest release](https://github.com/JashThakkar/Office-Apps/releases/latest).
3. Under **Assets**, download `Ledger-Setup.exe` and `Draft-Setup.exe`.
4. Double-click each one. It installs and opens by itself, and adds a desktop icon.

If Windows says "Windows protected your PC", click **More info**, then **Run anyway**. It says that because the apps aren't signed.

## With PowerShell

First time on that PC, install GitHub's tool, then close and reopen PowerShell:

```powershell
winget install --id GitHub.cli -e
```

Sign in:

```powershell
gh auth login
```

Download and install both apps:

```powershell
$d = "$env:TEMP\office-apps"; gh release download --repo JashThakkar/Office-Apps --pattern "*.exe" --dir $d --clobber; if ($?) { foreach ($n in 'Ledger', 'Draft') { Start-Process "$d\$n-Setup.exe" -Wait } }
```

## Without internet

Copy the two setup files to a USB stick and double-click them on the other PC.

## Update

Run the newer setup files the same way. Your documents and settings stay.

## Remove

Windows **Settings > Apps > Installed apps**, then uninstall Ledger or Draft. Your documents stay.
