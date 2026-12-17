# ECLAT-PLUS Windows SMS Agent — diagnostic

## 1. Service Windows

```powershell
Get-Service EclatPlusSmsAgent | Format-List *
Get-WinEvent -LogName Application -MaxEvents 50 |
  Where-Object { $_.ProviderName -like "*EclatPlus*" -or $_.Message -like "*SMS*" }
```

Si le service ne démarre pas :

```powershell
sc.exe qc EclatPlusSmsAgent
# Lancer à la main pour voir la console :
& "C:\EclatPlus\SmsAgent\EclatPlus.SmsAgent.exe"
```

## 2. Config & secrets

- Vérifier `C:\EclatPlus\SmsAgent\appsettings.json` (ne pas coller les secrets dans un ticket)
- Token cache : `C:\ProgramData\EclatPlus\SmsAgent\sms-agent.tokens.json`
- Contrôle pause : `...\sms-agent.control` ne doit pas contenir `pause` par erreur

## 3. Connexion ECLAT-PLUS

```powershell
Invoke-RestMethod https://eclat-plus.apps.grok.bot/api/health
```

Auth agent :

```powershell
$r = Invoke-RestMethod -Method Post `
  -Uri https://eclat-plus.apps.grok.bot/api/sms-agent/auth/token `
  -ContentType application/json `
  -Body (@{ bootstrapSecret = "<SECRET>"; label = "diag" } | ConvertTo-Json)
$h = @{ Authorization = "Bearer $($r.accessToken)" }
Invoke-RestMethod -Headers $h https://eclat-plus.apps.grok.bot/api/sms-agent/health
```

Erreurs fréquentes :

| Symptôme | Cause probable |
|----------|----------------|
| HTTP 503 bootstrap | `SMS_AGENT_BOOTSTRAP_SECRET` absent côté serveur |
| HTTP 401 bootstrap | Secret incorrect |
| HTTP 401 pending | Access token expiré / refresh KO |
| Timeouts | Pare-feu / DNS / pas d’HTTPS sortant |

## 4. Ozeki

REST v2 (docs officielles, port **9509**) :

```powershell
# Remplacer API key — ne pas logger la clé
Invoke-RestMethod -Method Post `
  -Uri http://127.0.0.1:9509/api/v2/messages `
  -Headers @{ Authorization = "Bearer <API_KEY>" } `
  -ContentType application/json `
  -Body (@{ to = "+2250700000000"; content = "test ECLAT-PLUS" } | ConvertTo-Json)
```

Vérifier :

- Service Ozeki démarré
- Utilisateur HTTP + API key
- Modem / SIM Orange CI connectés et route SMS active
- `ApiVersion` = `v2` (ou `legacy` + port 9501 si ancienne passerelle)

DLR :

```text
GET /api/v2/messages/{messageId}?view=status_only
```

## 5. File d’attente & doublons

- Statuts outbox : `pending` → `reserved` → `sent` / `failed`
- Réservation TTL ~2 min : si l’agent crash, le message redevient `pending`
- `clientReference` unique côté enqueue évite les doublons métier
- L’agent ignore les ids déjà `in-flight` localement

## 6. Pause / erreurs

```powershell
Set-Content C:\ProgramData\EclatPlus\SmsAgent\sms-agent.control "pause"
Set-Content C:\ProgramData\EclatPlus\SmsAgent\sms-agent.control "resume"
```

Backoff automatique en cas d’erreur réseau (jusqu’à 60 s) puis reprise de la boucle 5 s.

## 7. Checklist rapide

1. Service `Running`  
2. `/api/health` OK  
3. `/api/sms-agent/health` OK avec Bearer agent  
4. Ozeki `POST /api/v2/messages` → 201  
5. Enqueue un SMS test → `pending` → `sent`  
6. Modem envoie réellement le SMS
