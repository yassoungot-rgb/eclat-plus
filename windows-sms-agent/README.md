# ECLAT-PLUS Windows SMS Agent

Pont **HTTPS ECLAT-PLUS** ↔ **Ozeki SMS Gateway** (modem GSM + SIM Orange CI) sous forme de **.NET 8 Worker Service** Windows.

## Layout

```text
windows-sms-agent/
  EclatPlus.SmsAgent.sln
  src/EclatPlus.SmsAgent/     # Worker Service
  tests/EclatPlus.SmsAgent.Tests/
  scripts/Install-Service.ps1
  scripts/Uninstall-Service.ps1
  docs/STARTUP.md
  docs/DIAGNOSTICS.md
```

## Boucle runtime

1. Démarre avec Windows (service)
2. HTTPS vers ECLAT-PLUS
3. Auth token machine (+ refresh)
4. Fetch pending
5. Reserve avant envoi
6. Envoi Ozeki REST v2 `POST /api/v2/messages` (ou legacy configurable)
7. Capture réponse
8. Report résultat (+ DLR poll si dispo)
9. Boucle (défaut 5 s)

## Docs

- [Démarrage / install](docs/STARTUP.md)
- [Diagnostic](docs/DIAGNOSTICS.md)
- Analyse projet : store `docs/windows-sms-agent-analysis.md`

## Build

```bash
dotnet build EclatPlus.SmsAgent.sln -c Release
dotnet test  EclatPlus.SmsAgent.sln -c Release
```
