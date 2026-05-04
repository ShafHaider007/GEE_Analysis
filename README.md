# GEE_Analysis

Google Earth Engine scripts for land-cover / forest-change analysis.

## Forest change from classified rasters

The script `scripts/forest_change_gee.js` compares three classified rasters
for 2016, 2020, and 2024 inside an AOI shapefile.

Expected land-cover classes:

| Class | Land cover |
| --- | --- |
| 1 | Forest |
| 2 | Cropland |
| 3 | Grassland |
| 4 | Wetland |
| 5 | Settlement |
| 6 | Other land |

Deforestation is counted only when forest pixels are converted to a non-forest
class and are part of a connected forest-loss patch of at least **0.5 ha**.
At 10 m raster resolution this equals **50 pixels**.

### How to use

1. Upload the three classified rasters and AOI shapefile to Earth Engine Assets.
2. Open `scripts/forest_change_gee.js` in the Earth Engine Code Editor.
3. Replace these placeholders near the top of the script:
   - `users/your_username/classified_2016`
   - `users/your_username/classified_2020`
   - `users/your_username/classified_2024`
   - `users/your_username/aoi_shapefile`
4. Run the script.
5. Start the export tasks from the Earth Engine **Tasks** tab.

### Outputs

The script exports:

- `forest_change_2016_2020`: raster for forest change between 2016 and 2020.
- `forest_change_2020_2024`: raster for forest change between 2020 and 2024.
- `forest_change_summary_2016_2020_2020_2024`: CSV with total stable area,
  stable forest, deforested, enhanced, and other unchanged/changed area.
- `deforestation_class_details_2016_2020_2020_2024`: CSV showing how much
  valid deforestation converted from forest to each non-forest class.
- `class_transition_matrix_2016_2020_2020_2024`: CSV with class-to-class
  transitions for all land-cover classes.

Output change-raster codes:

| Code | Meaning |
| --- | --- |
| 1 | Stable forest |
| 2 | Deforestation, valid patch >= 0.5 ha |
| 3 | Forest gain / enhancement |
| 4 | Stable non-forest |
| 5 | Other non-forest transition |
| 6 | Small forest loss patch below 0.5 ha threshold |
