# Dream Chat for Windows

The desktop installer loads the same hosted Dream Chat client used by the website and mobile app, so all three share one interface. It requires an internet connection and uses the existing production API and sign-in configuration; website UI updates appear in the Windows app after the client is deployed.

From the repository root, install the desktop build dependencies and create the Windows installer:

```powershell
npm install --prefix client/desktop
npm run dist:win --prefix client/desktop
```

The installer is written to `client/desktop/release/`. Windows may show a SmartScreen warning because the installer is not code-signed.
