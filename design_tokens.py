"""単一のUIスペーシングとセマンティックカラー（物理・canvas座標には適用しない）。"""
SPACING = (0, 4, 8, 12, 16, 24, 32, 48, 64)
SURFACE = '#f8fafc'
TEXT = '#203648'
MUTED = '#476172'
CONTROL = '#e6edf3'
CONTROL_HOVER = '#d3e6ea'
PRIMARY = '#08695f'
PRIMARY_HOVER = '#09524b'
NAV = '#183448'
NAV_TEXT = '#d7e3ef'
NAV_ACTIVE = '#0e736b'
NAV_HOVER = '#29526a'
ON_PRIMARY = '#ffffff'
BODY = ('Yu Gothic UI', 10)
SECTION = ('Yu Gothic UI', 12, 'bold')
TITLE = ('Yu Gothic UI', 14, 'bold')


def space(*values):
    if not values or any(type(v) is not int or v not in SPACING for v in values):
        raise ValueError('未定義の余白トークン')
    return values[0] if len(values) == 1 else values
