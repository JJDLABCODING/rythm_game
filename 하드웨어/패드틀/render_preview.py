"""패드 틀 미리보기 그림: 왼쪽은 틀 전체(비스듬히), 오른쪽은 반으로 자른 단면(부품별 색).
make_stl.sh 가 만든 stl/·pv/ 를 읽어 png/<이름>.png 로 저장한다. (화면 없는 서버라 OpenSCAD 대신 matplotlib 으로 그림)
"""
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
import trimesh
from mpl_toolkits.mplot3d.art3d import Poly3DCollection

HERE = Path(__file__).resolve().parent
plt.rcParams['font.family'] = ['Noto Sans CJK KR', 'DejaVu Sans']

COLORS = {  # 부품 색, 이름
    'body': ((0.90, 0.88, 0.83), '틀(PLA)'),
    'ring': ((0.78, 0.30, 0.24), '누름 링'),
    'rubber': ((0.22, 0.22, 0.24), '고무판'),
    'foam': ((0.96, 0.84, 0.35), '스펀지'),
    'piezo': ((0.80, 0.60, 0.20), '피에조'),
}
LIGHT = np.array([0.35, -0.6, 0.75])
LIGHT /= np.linalg.norm(LIGHT)


def draw(ax, mesh, color, alpha=1.0):
    tri = mesh.vertices[mesh.faces]
    shade = 0.45 + 0.55 * np.clip(mesh.face_normals @ LIGHT, 0, 1)
    fc = np.clip(np.array(color)[None, :] * shade[:, None], 0, 1)
    pc = Poly3DCollection(tri, facecolors=np.c_[fc, np.full(len(fc), alpha)], edgecolors='none', linewidths=0)
    ax.add_collection3d(pc)


def frame(ax, meshes, elev, azim):
    allv = np.vstack([m.vertices for m in meshes])
    lo, hi = allv.min(0), allv.max(0)
    c = (lo + hi) / 2
    r = (hi - lo).max() / 2
    ax.set_xlim(c[0] - r, c[0] + r)
    ax.set_ylim(c[1] - r, c[1] + r)
    ax.set_zlim(c[2] - r * 0.5, c[2] + r * 0.5)
    ax.set_box_aspect((1, 1, 0.5))
    ax.view_init(elev=elev, azim=azim)
    ax.set_axis_off()


def main():
    (HERE / 'png').mkdir(exist_ok=True)
    for d in sorted((HERE / 'pv').iterdir()):
        name = d.name
        body = trimesh.load(HERE / 'stl' / f'{name}-body.stl')
        fig = plt.figure(figsize=(14, 6.4), dpi=110)
        fig.patch.set_facecolor('#f4efe4')
        ax1 = fig.add_subplot(1, 2, 1, projection='3d', computed_zorder=False)
        ax1.set_facecolor('#f4efe4')
        draw(ax1, body, COLORS['body'][0])
        frame(ax1, [body], 38, -60)
        ext = body.extents
        ax1.set_title(f'{name} 틀  —  바깥 {ext[0]:.0f} × {ext[1]:.0f} × 높이 {ext[2]:.0f} mm', fontsize=13)
        ax2 = fig.add_subplot(1, 2, 2, projection='3d', computed_zorder=False)
        ax2.set_facecolor('#f4efe4')
        parts = []
        for key in ('body', 'piezo', 'foam', 'rubber', 'ring'):
            f = d / f'{key}.stl'
            if f.exists() and f.stat().st_size > 200:
                m = trimesh.load(f)
                parts.append(m)
                draw(ax2, m, COLORS[key][0])
        frame(ax2, parts, 14, -90)
        ax2.set_title('단면 (앞쪽 절반을 잘라 본 모습)', fontsize=13)
        handles = [plt.Line2D([0], [0], marker='s', color='none', markerfacecolor=c, markersize=12, label=l) for c, l in COLORS.values()]
        fig.legend(handles=handles, loc='lower center', ncol=5, frameon=False, fontsize=11)
        fig.tight_layout(rect=(0, 0.06, 1, 1))
        out = HERE / 'png' / f'{name}.png'
        fig.savefig(out, facecolor=fig.get_facecolor())
        plt.close(fig)
        print(out.relative_to(HERE))


if __name__ == '__main__':
    main()
