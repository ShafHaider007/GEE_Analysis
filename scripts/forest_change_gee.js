// Google Earth Engine script for forest change analysis between classified rasters.
//
// Classes:
//   1 = Forest
//   2 = Cropland
//   3 = Grassland
//   4 = Wetland
//   5 = Settlement
//   6 = Other land
//
// Deforestation rule:
//   A forest-loss patch is counted as deforestation only when at least 50
//   connected 10 m pixels (0.5 ha) change from forest to any non-forest class.

// ---------------------------------------------------------------------------
// 1. INPUTS - replace these asset IDs with your uploaded Earth Engine assets.
// ---------------------------------------------------------------------------
var aoi = ee.FeatureCollection('users/your_username/aoi_shapefile');

var classified2016 = ee.Image('users/your_username/classified_2016');
var classified2020 = ee.Image('users/your_username/classified_2020');
var classified2024 = ee.Image('users/your_username/classified_2024');

// ---------------------------------------------------------------------------
// 2. PARAMETERS
// ---------------------------------------------------------------------------
var FOREST = 1;
var SCALE_M = 10;
var MIN_DEFORESTATION_PIXELS = 50; // 50 pixels * 100 m2 = 0.5 ha.
var PIXEL_AREA_HA = ee.Image.pixelArea().divide(10000);
var EXPORT_FOLDER = 'GEE_forest_change';

var CLASS_NAMES = ee.Dictionary({
  1: 'Forest',
  2: 'Cropland',
  3: 'Grassland',
  4: 'Wetland',
  5: 'Settlement',
  6: 'Other land'
});

// Output change raster codes:
//   1 = Stable forest
//   2 = Deforestation >= 0.5 ha patch
//   3 = Enhancement / forest gain
//   4 = Stable non-forest
//   5 = Other non-forest transition
//   6 = Small forest loss patch < 0.5 ha, not counted as deforestation
var CHANGE_CODES = ee.Dictionary({
  1: 'Stable forest',
  2: 'Deforestation >= 0.5 ha',
  3: 'Enhancement / forest gain',
  4: 'Stable non-forest',
  5: 'Other non-forest transition',
  6: 'Small forest loss < 0.5 ha'
});

Map.centerObject(aoi);
Map.addLayer(aoi, {}, 'AOI');

// ---------------------------------------------------------------------------
// 3. CHANGE ANALYSIS FUNCTIONS
// ---------------------------------------------------------------------------
function prepareClassImage(image, year) {
  return image
    .select(0)
    .toInt16()
    .clip(aoi)
    .rename('class_' + year);
}

function areaHa(mask) {
  var area = PIXEL_AREA_HA.updateMask(mask).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: aoi.geometry(),
    scale: SCALE_M,
    maxPixels: 1e13,
    tileScale: 4
  }).get('area');

  return ee.Number(ee.Algorithms.If(area, area, 0));
}

function buildChange(startImage, endImage, startYear, endYear) {
  var start = prepareClassImage(startImage, startYear);
  var end = prepareClassImage(endImage, endYear);
  var period = startYear + '_' + endYear;

  var forestLossCandidate = start.eq(FOREST).and(end.neq(FOREST));
  var connectedLossPixels = forestLossCandidate.connectedPixelCount(4096, true);

  var deforestation = forestLossCandidate
    .and(connectedLossPixels.gte(MIN_DEFORESTATION_PIXELS));
  var smallForestLoss = forestLossCandidate.and(deforestation.not());
  var stableForest = start.eq(FOREST).and(end.eq(FOREST));
  var enhancement = start.neq(FOREST).and(end.eq(FOREST));
  var stableNonForest = start.neq(FOREST).and(end.neq(FOREST)).and(start.eq(end));
  var otherNonForestTransition = start.neq(FOREST).and(end.neq(FOREST)).and(start.neq(end));

  var changeRaster = ee.Image(0)
    .where(stableForest, 1)
    .where(deforestation, 2)
    .where(enhancement, 3)
    .where(stableNonForest, 4)
    .where(otherNonForestTransition, 5)
    .where(smallForestLoss, 6)
    .updateMask(start.mask().and(end.mask()))
    .toInt16()
    .rename('forest_change_' + period)
    .clip(aoi);

  var summary = ee.Feature(null, {
    period: startYear + '-' + endYear,
    total_stable_ha: areaHa(stableForest.or(stableNonForest)),
    stable_forest_ha: areaHa(stableForest),
    deforested_ha: areaHa(deforestation),
    enhanced_forest_gain_ha: areaHa(enhancement),
    small_forest_loss_not_counted_ha: areaHa(smallForestLoss),
    stable_non_forest_ha: areaHa(stableNonForest),
    other_non_forest_transition_ha: areaHa(otherNonForestTransition)
  });

  var deforestationByEndClass = ee.FeatureCollection(
    ee.List.sequence(2, 6).map(function(classValue) {
      classValue = ee.Number(classValue);
      var convertedMask = deforestation.and(end.eq(classValue));

      return ee.Feature(null, {
        period: startYear + '-' + endYear,
        from_class: FOREST,
        from_class_name: CLASS_NAMES.get(ee.Number(FOREST).format()),
        to_class: classValue,
        to_class_name: CLASS_NAMES.get(classValue.format()),
        area_ha: areaHa(convertedMask)
      });
    })
  );

  var transitionMatrix = ee.FeatureCollection(
    ee.List.sequence(1, 6).map(function(fromClass) {
      fromClass = ee.Number(fromClass);

      return ee.List.sequence(1, 6).map(function(toClass) {
        toClass = ee.Number(toClass);
        var transitionMask = start.eq(fromClass).and(end.eq(toClass));

        return ee.Feature(null, {
          period: startYear + '-' + endYear,
          from_class: fromClass,
          from_class_name: CLASS_NAMES.get(fromClass.format()),
          to_class: toClass,
          to_class_name: CLASS_NAMES.get(toClass.format()),
          area_ha: areaHa(transitionMask)
        });
      });
    }).flatten()
  );

  return {
    period: period,
    start: start,
    end: end,
    changeRaster: changeRaster,
    summary: summary,
    deforestationByEndClass: deforestationByEndClass,
    transitionMatrix: transitionMatrix
  };
}

// ---------------------------------------------------------------------------
// 4. RUN ANALYSIS
// ---------------------------------------------------------------------------
var change2016To2020 = buildChange(classified2016, classified2020, 2016, 2020);
var change2020To2024 = buildChange(classified2020, classified2024, 2020, 2024);

Map.addLayer(change2016To2020.changeRaster, {
  min: 1,
  max: 6,
  palette: ['006400', 'ff0000', '00ff00', 'cccccc', 'ffa500', 'ffff00']
}, 'Forest change 2016-2020');

Map.addLayer(change2020To2024.changeRaster, {
  min: 1,
  max: 6,
  palette: ['006400', 'ff0000', '00ff00', 'cccccc', 'ffa500', 'ffff00']
}, 'Forest change 2020-2024');

var summaries = ee.FeatureCollection([
  change2016To2020.summary,
  change2020To2024.summary
]);

var deforestationDetails = change2016To2020.deforestationByEndClass
  .merge(change2020To2024.deforestationByEndClass);

var transitionDetails = change2016To2020.transitionMatrix
  .merge(change2020To2024.transitionMatrix);

print('Change raster codes', CHANGE_CODES);
print('Forest change summaries', summaries);
print('Deforestation by converted-to class', deforestationDetails);
print('Full class transition matrix', transitionDetails);

// ---------------------------------------------------------------------------
// 5. EXPORT OUTPUTS
// ---------------------------------------------------------------------------
Export.image.toDrive({
  image: change2016To2020.changeRaster,
  description: 'forest_change_2016_2020',
  folder: EXPORT_FOLDER,
  fileNamePrefix: 'forest_change_2016_2020',
  region: aoi.geometry(),
  scale: SCALE_M,
  maxPixels: 1e13
});

Export.image.toDrive({
  image: change2020To2024.changeRaster,
  description: 'forest_change_2020_2024',
  folder: EXPORT_FOLDER,
  fileNamePrefix: 'forest_change_2020_2024',
  region: aoi.geometry(),
  scale: SCALE_M,
  maxPixels: 1e13
});

Export.table.toDrive({
  collection: summaries,
  description: 'forest_change_summary_2016_2020_2020_2024',
  folder: EXPORT_FOLDER,
  fileNamePrefix: 'forest_change_summary_2016_2020_2020_2024',
  fileFormat: 'CSV'
});

Export.table.toDrive({
  collection: deforestationDetails,
  description: 'deforestation_class_details_2016_2020_2020_2024',
  folder: EXPORT_FOLDER,
  fileNamePrefix: 'deforestation_class_details_2016_2020_2020_2024',
  fileFormat: 'CSV'
});

Export.table.toDrive({
  collection: transitionDetails,
  description: 'class_transition_matrix_2016_2020_2020_2024',
  folder: EXPORT_FOLDER,
  fileNamePrefix: 'class_transition_matrix_2016_2020_2020_2024',
  fileFormat: 'CSV'
});
