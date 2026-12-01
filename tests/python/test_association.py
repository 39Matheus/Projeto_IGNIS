import math
import pytest
from shapely.geometry import LineString, box
from scripts.associate_grid import associate_line, cells_at

GRID=dict(x0=0,y0=0,cellSize=10,rows=3,cols=3)


def test_long_segment_visits_all_cells_with_exact_lengths():
    result=associate_line([[1,5],[29,5]],GRID)
    assert [s["cells"] for s in result["spans"]]==[[0],[1],[2]]
    assert [s["s1"]-s["s0"] for s in result["spans"]]==[9,10,9]


def test_border_uses_both_sides_without_double_counting_time():
    result=associate_line([[1,10],[29,10]],GRID)
    assert [s["cells"] for s in result["spans"]]==[[0,3],[1,4],[2,5]]
    assert sum(s["s1"]-s["s0"] for s in result["spans"])==28


def test_corner_contact_checks_cells_not_occupied_for_positive_time():
    result=associate_line([[1,1],[29,29]],GRID)
    assert result["events"][1]["cells"]==[0,1,3,4]
    assert [s["cells"] for s in result["spans"]]==[[0],[4],[8]]


def test_curved_reentry_and_reverse_orientation():
    coords=[[1,5],[25,5],[25,15],[5,15],[5,5]]
    forward=associate_line(coords,GRID)
    reverse=associate_line(list(reversed(coords)),GRID)
    assert math.isclose(forward["length"],LineString(coords).length)
    assert [s["cells"] for s in forward["spans"]]==list(reversed([s["cells"] for s in reverse["spans"]]))
    assert forward["spans"][0]["cells"]==forward["spans"][-1]["cells"]


def test_shapely_independent_intersections():
    line=LineString([[2,3],[27,23]])
    result=associate_line(list(line.coords),GRID)
    for span in result["spans"]:
        cell=span["cells"][0]; r,c=divmod(cell,3)
        expected=line.intersection(box(c*10,r*10,(c+1)*10,(r+1)*10)).length
        assert math.isclose(span["s1"]-span["s0"],expected,abs_tol=1e-7)


def test_outside_and_zero_length_rejected():
    with pytest.raises(ValueError): associate_line([[-1,5],[5,5]],GRID)
    with pytest.raises(ValueError): associate_line([[1,1],[1,1]],GRID)
    assert cells_at([30,30],GRID)==[8]
