// 리듬타운 타격 패드 틀 (고무판 + 피에조)
//
// 구조(아래에서 위로)
//   바닥판 ─ 가운데 받침(피에조 자리) ─ [피에조] ─ 스펀지 ─ 고무판 ─ 누름 링(나사 4개)
//   고무판 가장자리는 벽 안쪽 '턱'에 얹히고, 위에서 누름 링이 눌러 고정한다.
//   고무판 가운데는 아무 데도 닿지 않고 스펀지로만 피에조에 진동을 전한다(옆 패드·틀로 진동이 덜 샌다).
//
// 출력: openscad -o body.stl -D 'part="body"' pad.scad  (아래 '바꿀 수 있는 값' 참고, make_stl.sh 가 한꺼번에 뽑는다)
// 단위 mm. 출력 방향: body·ring 모두 지금 모양 그대로(바닥이 아래) — 받침(서포트) 필요 없음.

/* [바꿀 수 있는 값] */
shape = "round";        // "round"(원형) 또는 "square"(사각형)
pad_r = 100;            // 원형 고무판 반지름 (80~150)
pad_w = 150;            // 사각 고무판 한 변
rubber_t = 4;           // 고무판 두께
zones = 1;              // 1: 한 구역(센서 1개), 2: 좌우 두 구역(센서 2개, 고무판을 반으로 잘라 씀)
piezo_d = 35;           // 피에조 원판 지름 (27 또는 35)
foam_h = 10;            // 피에조 위 스펀지 높이 (받침 높이가 이만큼 낮아진다 — 감도 조절)
depth = 24;             // 바닥판 위 ~ 고무판 밑까지 속 깊이
split = false;          // true: 4조각으로 나눠 출력(큰 패드용), 조각 이음면에 필라멘트 핀 구멍
part = "body";          // "body" 틀, "ring" 누름 링, "cutaway"·"assembly" 미리보기(OpenSCAD 화면용),
                        // "pv_body"·"pv_rubber"·"pv_piezo"·"pv_foam"·"pv_ring" 미리보기 그림용 부품(cut=true 면 앞쪽 절반을 자름)
cut = false;

/* [고정 값] */
wall = 4;               // 벽 두께
floor_t = 3;            // 바닥 두께
clr = 0.6;              // 고무판 둘레 여유
ledge_w = 7;            // 고무판이 얹히는 턱 폭
ring_t = 3;             // 누름 링 두께
ring_overlap = 6;       // 누름 링이 고무판을 덮는 폭
lug_r = 6;              // 나사 귀 반지름
screw_pilot = 2.6;      // 나사 귀 구멍 (M3 셀프태핑 나사)
screw_hole = 3.4;       // 누름 링 나사 구멍
cable_d = 7;            // 케이블 구멍 (3.5mm 잭을 달면 6.2 로)
boss_r = piezo_d / 2 + 4;
rib_t = 2.4;
rib_h = 8;
pin_d = 1.95;           // 1.75mm 필라멘트를 꽂는 맞춤 핀 구멍
$fn = 128;

R_in = (shape == "round") ? pad_r + clr : pad_w / 2 + clr;      // 안쪽 반지름(사각형은 반 변)
R_out = R_in + wall;
H_ledge = floor_t + depth;                                      // 고무판 밑면 높이
H_top = H_ledge + rubber_t - 0.5;                               // 벽 윗면 (고무판이 0.5mm 눌리게)
boss_top = H_ledge - foam_h;
zone_x = (zones == 2) ? R_in * 0.48 : 0;                        // 두 구역일 때 피에조 자리 x
div_t = 8;                                                      // 두 구역 칸막이 두께(양쪽 고무판이 4mm씩 얹힘)

// 2D 모양: o 만큼 바깥(+)/안쪽(-)
module shape2d(o = 0) {
    if (shape == "round") circle(r = pad_r + o);
    else offset(delta = o) square(pad_w, center = true);
}

// 나사 귀 위치: 원형은 45도 방향 4곳, 사각형은 네 모서리
function lug_pos() = (shape == "round")
    ? [for (a = [45, 135, 225, 315]) [ (R_out + 1) * cos(a), (R_out + 1) * sin(a) ]]
    : [for (sx = [-1, 1], sy = [-1, 1]) [ sx * (R_out - 1), sy * (R_out - 1) ]];

// 케이블 구멍 방향(도): 한 구역은 앞(-y), 두 구역은 좌우 바깥
function cable_angles() = (zones == 2) ? [180, 0] : [270];

module lugs(h) { for (p = lug_pos()) translate([p[0], p[1], 0]) cylinder(r = lug_r, h = h); }

module body_raw() {
    difference() {
        union() {
            linear_extrude(H_top) shape2d(clr + wall);
            lugs(H_top);
        }
        // 고무판 자리
        translate([0, 0, H_ledge]) linear_extrude(rubber_t + 1) shape2d(clr);
        // 속: 아래는 넓고, 위로 갈수록 45도로 좁아져 턱이 된다(받침 없이 출력)
        translate([0, 0, floor_t]) linear_extrude(H_ledge - floor_t - ledge_w - clr) shape2d(clr);
        hull() {
            translate([0, 0, H_ledge - ledge_w - clr - 0.01]) linear_extrude(0.01) shape2d(clr);
            translate([0, 0, H_ledge - 0.01]) linear_extrude(0.02) shape2d(-ledge_w);
        }
        // 고무판 자리 둘레 손가락 홈 2곳(고무판 꺼낼 때)
        for (a = [0, 180]) rotate(a + 90) translate([R_in - 1, 0, H_ledge + 0.01]) cylinder(r = 7, h = rubber_t + 1);
        // 케이블 구멍
        for (a = cable_angles()) rotate(a) translate([R_in - 2, 0, floor_t + rib_h + 6]) rotate([0, 90, 0]) cylinder(d = cable_d, h = wall + 4, $fn = 32);
        // 나사 귀 구멍
        for (p = lug_pos()) translate([p[0], p[1], H_top - 14]) cylinder(d = screw_pilot, h = 15, $fn = 24);
        // 바닥 고무발 자리 4곳
        for (a = [45, 135, 225, 315]) rotate(a) translate([R_in * 0.72, 0, -0.01]) cylinder(d = 12.5, h = 1.2, $fn = 48);
    }
}

// 속에 넣는 것들: 피에조 받침, 보강 살, (두 구역) 칸막이
module inner_parts() {
    intersection() {
        translate([0, 0, floor_t - 0.01]) linear_extrude(H_ledge - floor_t + 0.01) shape2d(clr + 0.5);
        union() {
            // 피에조 받침: 위에 피에조 홈(1.2mm)과 케이블 홈
            for (x = (zones == 2) ? [-zone_x, zone_x] : [0]) translate([x, 0, 0]) difference() {
                cylinder(r = boss_r, h = boss_top);
                translate([0, 0, boss_top - 1.2]) cylinder(d = piezo_d + 1, h = 2);
                translate([0, -2, boss_top - 2.5]) cube([boss_r + 1, 4, 3]);
                translate([0, 0, -1]) cylinder(r = boss_r - 6, h = boss_top - 4);   // 속을 비워 재료 절약
            }
            // 보강 살(대각선 방향)
            for (a = [45, 135, 225, 315]) rotate(a) translate([0, -rib_t / 2, 0]) cube([R_out * 1.5, rib_t, floor_t + rib_h]);
            // 4조각으로 나눌 때: 자르는 선을 따라 두꺼운 살(핀 구멍 자리)
            if (split) for (a = [0, 90]) rotate(a) translate([-R_out * 1.5, -5, 0]) cube([R_out * 3, 10, floor_t + rib_h]);
            // 두 구역 칸막이: 고무판 두 장이 4mm씩 얹힌다
            if (zones == 2) translate([-div_t / 2, -R_out, 0]) cube([div_t, 2 * R_out, H_ledge]);
        }
    }
}

module body() {
    difference() {
        union() { body_raw(); inner_parts(); }
        // 받침 속 비운 곳이 보강 살로 막히지 않게 다시 판다
        for (x = (zones == 2) ? [-zone_x, zone_x] : [0]) translate([x, 0, -1]) cylinder(r = boss_r - 6, h = boss_top - 4 + 1);
    }
}

// 누름 링: 벽 위에 얹혀 고무판 가장자리를 6mm 눌러 준다
module ring() {
    difference() {
        linear_extrude(ring_t) union() {
            shape2d(clr + wall);
            for (p = lug_pos()) translate(p) circle(r = lug_r);
        }
        translate([0, 0, -1]) linear_extrude(ring_t + 2) shape2d(-ring_overlap);
        for (p = lug_pos()) translate([p[0], p[1], -1]) {
            cylinder(d = screw_hole, h = ring_t + 2, $fn = 24);
            translate([0, 0, ring_t - 1.6 + 1]) cylinder(d1 = screw_hole, d2 = 6.6, h = 1.61, $fn = 24);   // 접시머리 자리
        }
    }
}

// 4조각으로 나눈 한 조각(+x, +y) + 이음면 핀 구멍
module quarter(o) {
    difference() {
        intersection() {
            children();
            translate([0, 0, -1]) cube([R_out * 2, R_out * 2, 100]);
        }
        // 이음면(x=0, y=0)에 핀 구멍: 보강 살·벽·나사 귀를 지나는 곳
        for (r = [boss_r + 14 : 38 : R_in - 8]) {
            translate([-0.01, r, floor_t + rib_h / 2]) rotate([0, 90, 0]) cylinder(d = pin_d, h = 8, $fn = 16);
            translate([r, -0.01, floor_t + rib_h / 2]) rotate([-90, 0, 0]) cylinder(d = pin_d, h = 8, $fn = 16);
        }
        if (o) {
            translate([-0.01, R_in + wall / 2, H_top * 0.6]) rotate([0, 90, 0]) cylinder(d = pin_d, h = 8, $fn = 16);
            translate([R_in + wall / 2, -0.01, H_top * 0.6]) rotate([-90, 0, 0]) cylinder(d = pin_d, h = 8, $fn = 16);
        }
    }
}

// ---------- 미리보기용 부품 ----------
module rubber_preview() {
    color([0.15, 0.15, 0.15]) translate([0, 0, H_ledge]) {
        if (zones == 2) {
            for (s = [-1, 1]) intersection() {
                linear_extrude(rubber_t) shape2d(0);
                translate([s > 0 ? 0.5 : -R_out * 2 - 0.5, -R_out * 2, -1]) cube([R_out * 2, R_out * 4, rubber_t + 2]);
            }
        } else linear_extrude(rubber_t) shape2d(0);
    }
}
module piezo_foam_preview() {
    for (x = (zones == 2) ? [-zone_x, zone_x] : [0]) translate([x, 0, 0]) {
        color([0.85, 0.65, 0.2]) translate([0, 0, boss_top - 1.2]) cylinder(d = piezo_d, h = 0.5);           // 피에조(놋쇠)
        color([0.95, 0.95, 0.9]) translate([0, 0, boss_top - 0.7]) cylinder(d = piezo_d * 0.65, h = 0.3);   // 세라믹
        color([0.95, 0.85, 0.35, 0.9]) translate([0, 0, boss_top - 0.4]) cylinder(d1 = piezo_d * 0.7, d2 = piezo_d * 0.45, h = foam_h + 0.4);  // 스펀지
    }
}

module cut_half() {
    if (cut) difference() { children(); translate([-R_out * 2, -R_out * 4, -5]) cube([R_out * 4, R_out * 4, 100]); }
    else children();
}
module piezo_only() { for (x = (zones == 2) ? [-zone_x, zone_x] : [0]) translate([x, 0, boss_top - 1.2]) cylinder(d = piezo_d, h = 0.8); }
module foam_only() { for (x = (zones == 2) ? [-zone_x, zone_x] : [0]) translate([x, 0, boss_top - 0.4]) cylinder(d1 = piezo_d * 0.7, d2 = piezo_d * 0.45, h = foam_h + 0.4); }

if (part == "body") {
    if (split) quarter(true) body(); else body();
} else if (part == "ring") {
    if (split) quarter(false) ring(); else ring();
} else if (part == "assembly") {
    color([0.93, 0.91, 0.86]) body();
    piezo_foam_preview();
    rubber_preview();
    color([0.75, 0.25, 0.2]) translate([0, 0, H_top + 0.2]) ring();
} else if (part == "pv_body") { cut_half() body();
} else if (part == "pv_ring") { cut_half() translate([0, 0, H_top + 0.2]) ring();
} else if (part == "pv_rubber") { cut_half() rubber_preview();
} else if (part == "pv_piezo") { cut_half() piezo_only();
} else if (part == "pv_foam") { cut_half() foam_only();
} else if (part == "cutaway") {
    difference() {
        union() {
            color([0.93, 0.91, 0.86]) body();
            piezo_foam_preview();
            rubber_preview();
            color([0.75, 0.25, 0.2]) translate([0, 0, H_top + 0.2]) ring();
        }
        translate([-R_out * 2, -R_out * 4, -5]) cube([R_out * 4, R_out * 4, 100]);    // 앞쪽 절반을 잘라 속을 보인다
    }
}
