from scripts.prepare_city_layers import meters,building_height,surface_class,rasterize

def test_heights_preserve_source_and_do_not_claim_unknown_as_measured():
    assert meters("30 ft")==9.144
    assert meters("12,5 m")==12.5
    assert meters("10;20") is None
    assert building_height({"height":"18","building:levels":"3"})["heightM"]==18
    assert building_height({"building:levels":"4"})["heightM"]==12
    assert building_height({})["heightSource"].startswith("padrão")
    assert building_height({"height":"10","min_height":"3"})["minHeightM"]==3

def test_surface_classes_do_not_treat_every_landuse_as_vegetation():
    assert surface_class({"landuse":"residential"})==0
    assert surface_class({"building":"yes","landuse":"forest"})==2
    assert surface_class({"natural":"water"})==4

def test_raster_is_sparse_and_buildings_override_larger_vegetation_polygon():
    def feature(kind,ring):return {"properties":{"surfaceClass":kind},"geometry":{"type":"Polygon","coordinates":[ring]}}
    features=[feature(1,[[0,0],[20,0],[20,20],[0,20],[0,0]]),feature(2,[[0,0],[8,0],[8,10],[0,10],[0,0]])]
    grid=dict(x0=0,y0=0,cols=3,rows=3,cellSize=10)
    classes=rasterize(features,grid)
    assert classes[0]==2 and classes[1]==1
    assert 8 not in classes
