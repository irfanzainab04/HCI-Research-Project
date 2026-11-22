# Deploying the study to Azure

The study runs on one small Linux server on Azure for Students. Participants open a
link like `https://20-1-2-3.sslip.io` in Chrome; nothing is installed on their side.
The server keeps the logs on its own disk and sends screen recordings to Google Drive.

You need: an Azure for Students account (university email, no card), this repo on your
laptop with `backend/.env`, `backend/google-client.json` and a fresh
`backend/google-token.json`, and Windows PowerShell.

## 1. Create the server (Azure portal, about 15 minutes)

1. Sign in at portal.azure.com with your Azure for Students account.
2. **Virtual machines → Create → Azure virtual machine.** Fill in:

   | Setting | Value |
   |---|---|
   | Resource group | Create new: `study` |
   | Virtual machine name | `study-server` |
   | Region | One near your participants that offers B1s |
   | Availability options | No infrastructure redundancy required |
   | Security type | Standard |
   | Image | Ubuntu Server 24.04 LTS – x64 Gen2 |
   | Size | **Standard_B2ats_v2** (about $4.50 a month; B1s is retiring). Use a region from your subscription's allowed list (Policy → Assignments) where the size is not greyed out |
   | Authentication type | SSH public key |
   | Username | `azureuser` |
   | SSH public key source | Generate new key pair, key pair name `study-key` |
   | Public inbound ports | Allow selected ports: **SSH (22), HTTP (80), HTTPS (443)** |

3. **Disks tab:** OS disk type Standard SSD. Keep the default size.
4. **Management tab:** make sure **Auto-shutdown is off**, or the study goes offline every evening.
5. **Review + create → Create.** Azure offers the private key **once**: choose
   **Download private key and create resource**. Move `HCI-key.pem` to
   `C:\Users\<you>\.ssh\`.
6. When it finishes, open the server and copy its **Public IP address**. Check that the
   IP is **Static** (Networking → the IP → Configuration); a dynamic IP changes the link
   after a restart.

## 2. Put the study on it (laptop, about 10 minutes)

In PowerShell, from the repo folder (replace the IP and key path):

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\deploy.ps1 -Server azureuser@20.1.2.3 -Key $HOME\.ssh\HCI-key.pem -Secrets -Setup
```

The first connection asks nothing (the server's fingerprint is accepted automatically).
At the end it prints the study's address, for example `https://20-1-2-3.sslip.io`.
The HTTPS certificate can take a minute the first time.

`-ExecutionPolicy Bypass` lets Windows run the script once without changing any setting.

## 3. Check it before sending the link

1. Open the address in Chrome. You should see **Start the study**.
2. Do a test run **with the experimenter entry, not Start the study**, so no real code is
   used up. Add `?experimenter` to the address (for example
   `https://20-1-2-3.sslip.io/?experimenter`), open "Experimenter: enter a participant code",
   type `P48`, and go through a few screens, including the recording step. Participants
   never see this entry: it only appears with `?experimenter`.
3. Check the server and Drive:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\deploy\deploy.ps1 -Server azureuser@20.1.2.3 -Key $HOME\.ssh\HCI-key.pem -Status
   ```
   You want `"signedIn":true`, `"lastError":null`, and `active` twice. The test video
   should appear in the **Study recordings** folder in Drive within a few minutes.
4. Remove the test log so P48 is free again:
   ```powershell
   ssh -i $HOME\.ssh\HCI-key.pem azureuser@20.1.2.3 "rm study/logs/P48.jsonl"
   ```

`/dev` and the dashboard preview pages are switched off on the server, because they show
the tasks. Use `-Status` instead.

## Running the study

| When | What to do |
|---|---|
| Every 7 days | Renew the Google sign-in: `python scripts\google_signin.py`, then `deploy.ps1 ... -TokenOnly`. While the Google app is in Testing mode, the sign-in expires after 7 days and recordings stop uploading (they wait on the server). |
| Before each session day | `deploy.ps1 ... -Status` |
| After changing code or study files | `deploy.ps1 ...` (no switches). Logs, recordings and secrets on the server are kept. Do not change study content once data collection has started. |
| To analyse | `powershell -ExecutionPolicy Bypass -File .\deploy\get-logs.ps1 -Server azureuser@20.1.2.3 -Key $HOME\.ssh\HCI-key.pem`, then run `logs_to_tables.py` and `log_report.py` on the `logs\server-<date>` folder it creates. |
| After the study | Download the logs, check every recording is in Drive, then delete the `study` resource group in the portal so nothing keeps running. |

## Good to know

- **Cost.** A B1s server, its disk and a public IP are covered by the free services or
  the $100 student credit. Check **Cost Management** in the portal once a week.
- **One program, one worker.** The code assignment and the recording uploads rely on that;
  `server_setup.sh` sets it up this way. Do not add workers.
- **Groq's free tier** limits requests per minute; schedule sessions so only one or two
  run at the same time.
- **Where the data is.** Logs are on the Azure server until you download them; recordings
  are in your Google Drive. Name both in the ethics application.
- **If the app stops:** `ssh -i <key> azureuser@<ip> "sudo journalctl -u study -n 50"`
  shows its last messages. It restarts by itself after a crash or a reboot.
