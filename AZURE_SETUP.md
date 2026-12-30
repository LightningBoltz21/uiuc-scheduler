# Azure Cloud Functions Setup for UIUC Scheduler

This guide explains how to set up Azure Cloud Functions for real-time course availability checking.

## What This Provides

The Azure Function fetches live course availability status from UIUC Course Explorer:
- **Open/Closed/Restricted** status for each course section
- **5-minute caching** to reduce load on UIUC servers

**Note:** UIUC Course Explorer does NOT provide numeric seat counts (enrolled/capacity). Only availability status is available.

## Prerequisites

1. **Azure Account** - Sign up at https://azure.microsoft.com/free/students/ (free tier available)
2. **Azure CLI** - Install from https://docs.microsoft.com/cli/azure/install-azure-cli
3. **Node.js 24+** and npm installed locally

## Step 1: Create Azure Resources

Open your terminal and run these commands:

```bash
# Login to Azure
az login

# Create resource group
az group create --name uiuc-scheduler-rg --location eastus

# Create storage account (required for Azure Functions)
az storage account create \
  --name uiucschedsa \
  --location eastus \
  --resource-group uiuc-scheduler-rg \
  --sku Standard_LRS

# Create Azure Function App (Node.js 24)
az functionapp create \
  --resource-group uiuc-scheduler-rg \
  --consumption-plan-location eastus \
  --runtime node \
  --runtime-version 24 \
  --functions-version 4 \
  --name uiuc-scheduler-functions \
  --storage-account uiucschedsa
```

## Step 2: Configure CORS

Allow the website to call the Azure Function, and `localhost` if you want to test with a local website:

```bash
az functionapp cors add \
  --name uiuc-scheduler-functions \
  --resource-group uiuc-scheduler-rg \
  --allowed-origins https://uiucscheduler.org http://localhost:3000
```

## Step 3: Connect GitHub Actions

`.github/workflows/main_uiuc-scheduler-functions.yml` deploys the function. It signs in to Azure with three repository secrets, whose names start with `AZUREAPPSERVICE_CLIENTID_`, `AZUREAPPSERVICE_TENANTID_` and `AZUREAPPSERVICE_SUBSCRIPTIONID_`.

The Azure portal creates them: open the function app, go to **Deployment Center**, choose **GitHub**, and pick this repository and the `main` branch. For a new function app, the names of the secrets are different, so change them in the workflow.

## Step 4: Deploy

The function deploys automatically when changes under `apps/backend/` are pushed to `main`.

To deploy manually, open the **Actions** tab on GitHub, select **Build and deploy Node.js project to Azure Function App**, and click **Run workflow**.

## Testing

### Test Locally

```bash
# Install Azure Functions Core Tools
npm install -g azure-functions-core-tools@4

# Navigate to backend
cd apps/backend

# Install dependencies
npm install

# Build
npm run build

# Start function locally
func start

# Test in another terminal
curl "http://localhost:7071/api/classSection?term=202702&subject=CS&courseNumber=225&crn=31208"
```

Expected response:
```json
{
  "crn": "31208",
  "availability": "Open",
  "status": "open",
  "restrictions": "",
  "lastUpdated": "2026-12-29T..."
}
```

### Test Production

After deployment completes:

```bash
curl "https://uiuc-scheduler-functions.azurewebsites.net/api/classSection?term=202702&subject=CS&courseNumber=225&crn=31208"
```

### Test with the Website

Start the function with `func start --cors http://localhost:3000`, so that the browser may call it. Then:

```bash
cd apps/website
REACT_APP_AZURE_FUNCTION_URL=http://localhost:7071/api yarn start

# Open http://localhost:3000 and hover over a course section.
# You should see its status (Open/Closed/Restricted).
```

## Monitoring

View function logs and metrics:

```bash
# Stream live logs
az webapp log tail \
  --name uiuc-scheduler-functions \
  --resource-group uiuc-scheduler-rg

# View metrics in Azure Portal
az functionapp show \
  --name uiuc-scheduler-functions \
  --resource-group uiuc-scheduler-rg \
  --query "defaultHostName" -o tsv
```

Then open: https://portal.azure.com and navigate to your function app.

## Troubleshooting

### Function not responding

Check if the function is running:
```bash
az functionapp show \
  --name uiuc-scheduler-functions \
  --resource-group uiuc-scheduler-rg \
  --query "state"
```

### CORS errors in browser

Ensure your domain is added to CORS:
```bash
az functionapp cors show \
  --name uiuc-scheduler-functions \
  --resource-group uiuc-scheduler-rg
```

### Deployment failed

Check deployment logs in GitHub Actions:
- Go to **Actions** tab
- Click on the failed workflow run
- Review the logs for error messages
