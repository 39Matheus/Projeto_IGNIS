import pytest
from scripts.prepare_grid import make_grid


def test_rectangular_grid_includes_offroad_space():
    grid=make_grid([250000,9350000,250030,9350020],10,10,100,"EPSG:32725")
    assert (grid["cols"],grid["rows"]) == (5,4)
    assert len(grid["classes"]) == 20 and set(grid["classes"]) == {0}
    assert len(grid["vertices"]) == 30


def test_grid_budgets_and_resolution():
    with pytest.raises(ValueError): make_grid([0,0,100,100],0,0,100,"EPSG:32725")
    with pytest.raises(ValueError): make_grid([0,0,100,100],1,0,10,"EPSG:32725")
