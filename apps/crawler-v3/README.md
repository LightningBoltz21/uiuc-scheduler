# UIUC Crawler v3

Web scraper for UIUC Course Explorer that generates JSON data for UIUC Scheduler.

## Overview

This crawler reads course data from Course Explorer's [XML API](https://courses.illinois.edu/cisapp/explorer/schedule.xml) and outputs structured JSON files compatible with the UIUC Scheduler frontend.

One request (`/cisapp/explorer/schedule/<year>/<term>/<subject>.xml?mode=cascade`) returns every course and section of a subject, so a term takes about 190 requests. Each subject is saved as soon as it is fetched, so a run that gets blocked resumes where it stopped.

## Installation

```bash
npm install
```

## Usage

```bash
# Run the crawler
npm start

# Build TypeScript
npm run build

# Test the parser
npm test
```

## Output

Generated JSON files are stored in the `data/` directory:
examples below:
- `202502.json` - Course data for Spring 2025
- `index.json` - List of available terms

## Data Format

The output follows the UIUC Scheduler crawler format with tuple-based structures and shared caches to minimize JSON size.

### Building Coordinates Data

The `coordinates.csv` file contains building location data for mapping course locations. Building coordinates and addresses were sourced from the [UIUC Campus Building Database](https://answers.uillinois.edu/illinois/57128) and from [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors, ODbL), which are the rows without a Place ID.

Each crawl ends with a list of the buildings that are missing here. Those classes aren't shown on the map.

CSV Format:
- **Place ID**: UIUC's internal building identifier (can be empty)
- **Title**: Building name, spelled exactly like in Course Explorer ("Sidney Lu Mech Engr Bldg")
- **Latitude/Longitude**: Geographic coordinates
- **Address**: Full street address
