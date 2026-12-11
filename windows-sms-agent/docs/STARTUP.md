# ECLAT-PLUS Windows SMS Agent — démarrage

## Prérequis

- Windows 10/11 ou Windows Server x64
- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0) (pour publish) — l’installeur peut publier self-contained
- **Ozeki SMS Gateway** avec utilisateur HTTP / clé API REST v2 (port typique **9509**)
- Modem GSM USB + SIM Orange CI attaché à Ozeki
- Secret serveur `SMS_AGENT_BOOTSTRAP_SECRET` configuré sur ECLAT-PLUS (Live / VPS)
- Sortie HTTPS vers `https://eclat-plus.apps.grok.bot` (ou votre URL)

## Configuration

1. Copier `appsettings.Example.json` → `appsettings.json`
2. Renseigner :
   - `SmsAgent:EclatPlusBaseUrl`
   - `SmsAgent:BootstrapSecret` (= secret serveur, jamais commit / jamais loggé)
   - `SmsAgent:Ozeki:ApiKey` (REST v2) **ou** Username/Password
   - `SmsAgent:Ozeki:ApiVersion` = `v2` (défaut) ou `legacy`
   - `SmsAgent:SyncIntervalSeconds` (défaut **5**)

## Installation service (auto-start)

PowerShell **Administrateur** depuis le dépôt :

```powershell
cd windows-sms-agent\scripts
.\Install-Service.ps1 `
  -BootstrapSecret "<SMS_AGENT_BOOTSTRAP_SECRET>" `
  -OzekiApiKey "<OZEKI_API_KEY>" `
  -EclatPlusBaseUrl "https://eclat-plus.apps.grok.bot"
```

Le service `EclatPlusSmsAgent` démarre automatiquement (delayed-auto) avec Windows.

## Désinstallation

```powershell
.\Uninstall-Service.ps1 -RemovePublishDir -RemoveDataDir
```

## Exécution interactive (debug)

```powershell
cd windows-sms-agent\src\EclatPlus.SmsAgent
dotnet run
```

## Pause / reprise / restart

Fichier contrôle (défaut `C:\ProgramData\EclatPlus\SmsAgent\sms-agent.control`) :

| Contenu | Effet |
|---------|--------|
| `pause` | Stoppe le traitement (service reste up) |
| `resume` | Reprend |
| `restart` | Ré-auth + reprise |

## File d’attente côté ECLAT-PLUS

Enqueue admin (session Bearer `admin` / `superadmin`) :

```http
POST /api/sms-agent/enqueue
Authorization: Bearer <user-session>
Content-Type: application/json

{ "to": "+2250700000000", "body": "Bonjour ECLAT-PLUS", "clientReference": "order-123" }
```

L’agent :

1. Auth / refresh token machine  
2. `GET /api/sms-agent/pending`  
3. `POST /api/sms-agent/reserve`  
4. Envoi Ozeki `POST /api/v2/messages`  
5. `POST /api/sms-agent/report`  
6. DLR optionnel → `POST /api/sms-agent/dlr`
