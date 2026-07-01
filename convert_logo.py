"""AI 파일을 SVG로 변환하는 스크립트"""
import os

ai_path = r'z:\5.홍보\홍보자료\로고\목련로고.ai'
height = 356.0  # bounding box height (Y축 반전용)

with open(ai_path, 'r', encoding='latin-1') as f:
    content = f.read()

lines = content.split('\n')
tokens = []
for line in lines:
    line = line.strip()
    if line.startswith('%') or not line:
        continue
    tokens.extend(line.split())

paths = []
current_path = []
current_color = '#009DBF'

i = 0
while i < len(tokens):
    t = tokens[i]
    # 색상 설정: r g b Xa
    if t == 'Xa' and i >= 3:
        try:
            r = float(tokens[i-3])
            g = float(tokens[i-2])
            b = float(tokens[i-1])
            current_color = '#{:02X}{:02X}{:02X}'.format(
                int(r*255), int(g*255), int(b*255))
        except ValueError:
            pass
        i += 1
        continue
    # moveto
    if t == 'm' and i >= 2:
        try:
            if current_path:
                paths.append((current_color, ' '.join(current_path)))
            x, y = float(tokens[i-2]), float(tokens[i-1])
            current_path = [f'M {x},{height-y}']
        except ValueError:
            pass
    # lineto
    elif t == 'L' and i >= 2:
        try:
            x, y = float(tokens[i-2]), float(tokens[i-1])
            current_path.append(f'L {x},{height-y}')
        except ValueError:
            pass
    # curveto
    elif t == 'C' and i >= 6:
        try:
            x1,y1 = float(tokens[i-6]), float(tokens[i-5])
            x2,y2 = float(tokens[i-4]), float(tokens[i-3])
            x3,y3 = float(tokens[i-2]), float(tokens[i-1])
            current_path.append(
                f'C {x1},{height-y1} {x2},{height-y2} {x3},{height-y3}')
        except ValueError:
            pass
    # fill (닫기)
    elif t == 'f':
        if current_path:
            current_path.append('Z')
            paths.append((current_color, ' '.join(current_path)))
            current_path = []
    i += 1

# SVG 생성
svg_parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 428 356"',
    '     width="428" height="356">'
]
for color, d in paths:
    svg_parts.append(f'  <path fill="{color}" d="{d}"/>')
svg_parts.append('</svg>')
svg_content = '\n'.join(svg_parts)

out_dir = r'c:\강유근\7. AIDocuFlux\static\img'
os.makedirs(out_dir, exist_ok=True)
out_path = os.path.join(out_dir, 'logo.svg')
with open(out_path, 'w', encoding='utf-8') as f:
    f.write(svg_content)

print(f'SVG 저장됨: {out_path}')
print(f'path 수: {len(paths)}')
for c, d in paths[:3]:
    print(f'  color={c}, d[:60]={d[:60]}')
