"""
목련로고.ai → static/img/logo.svg 변환 스크립트
PostScript AI5 형식의 경로 데이터를 SVG로 변환합니다.
"""
import re
import os

SRC = r"z:\5.홍보\홍보자료\로고\목련로고.ai"
DST = os.path.join(os.path.dirname(__file__), "static", "img", "logo.svg")
HEIGHT = 356  # BoundingBox 높이 (Y축 반전용)


def fy(y):
    """PostScript Y → SVG Y (Y축 반전)"""
    return round(HEIGHT - y, 3)


def parse_paths(content):
    """AI 파일에서 색상+경로 블록을 파싱해 SVG path 리스트 반환"""
    svg_paths = []

    # 색상+경로 블록을 분리 (Xa ~ f 사이)
    blocks = re.split(r'\n(?=[\d.]+\s+[\d.]+\s+[\d.]+\s+Xa)', content)

    for block in blocks:
        lines = block.strip().splitlines()
        if not lines:
            continue

        # 색상 라인 찾기
        color_hex = None
        path_lines = []
        for line in lines:
            line = line.strip()
            if re.match(r'^[\d.]+\s+[\d.]+\s+[\d.]+\s+Xa', line):
                parts = line.split()
                r = int(float(parts[0]) * 255)
                g = int(float(parts[1]) * 255)
                b = int(float(parts[2]) * 255)
                color_hex = f"#{r:02x}{g:02x}{b:02x}"
            elif line and color_hex:
                path_lines.append(line)

        if not color_hex or not path_lines:
            continue

        # 경로 명령을 SVG d 속성으로 변환
        d_parts = []
        for line in path_lines:
            line = line.strip()
            if not line or line in ('u', 'U'):
                continue

            # f = closepath fill
            if line == 'f':
                d_parts.append('Z')
                break

            # 숫자 추출 + 명령어
            tokens = line.split()
            if not tokens:
                continue
            cmd = tokens[-1]
            nums = list(map(float, tokens[:-1]))

            if cmd == 'm' and len(nums) >= 2:
                d_parts.append(f"M {nums[0]} {fy(nums[1])}")
            elif cmd == 'L' and len(nums) >= 2:
                d_parts.append(f"L {nums[0]} {fy(nums[1])}")
            elif cmd == 'C' and len(nums) >= 6:
                d_parts.append(
                    f"C {nums[0]} {fy(nums[1])} "
                    f"{nums[2]} {fy(nums[3])} "
                    f"{nums[4]} {fy(nums[5])}"
                )

        if d_parts:
            svg_paths.append((color_hex, ' '.join(d_parts)))

    return svg_paths


def main():
    # 파일 읽기
    try:
        with open(SRC, 'r', encoding='latin-1') as f:
            content = f.read()
        print(f"파일 읽기 성공: {len(content)} bytes")
    except FileNotFoundError:
        print(f"파일을 찾을 수 없습니다: {SRC}")
        return

    paths = parse_paths(content)
    print(f"변환된 경로 수: {len(paths)}")

    if not paths:
        print("경로를 파싱하지 못했습니다.")
        return

    # SVG 생성
    path_tags = "\n  ".join(
        f'<path fill="{color}" d="{d}"/>'
        for color, d in paths
    )
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 428 356" width="60" height="50">
  {path_tags}
</svg>'''

    with open(DST, 'w', encoding='utf-8') as f:
        f.write(svg)
    print(f"저장 완료: {DST}")


if __name__ == '__main__':
    main()
