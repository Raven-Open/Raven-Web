/**
 * Pure, zero-dependency Code 128B (ASCII 32–126) barcode encoder.
 *
 * Produces module-level boolean arrays (true = dark bar, false = light space)
 * with ISO/IEC 15417 10-module quiet zones on both sides, Start Code B (104),
 * Mod-103 checksum, and Stop pattern (106) including the 2-module termination bar.
 */

/** Standard ISO/IEC 15417 bar/space width patterns for symbol values 0–106. */
const PATTERNS: readonly string[] = [
	'212222', // 0
	'222122', // 1
	'222221', // 2
	'121223', // 3
	'121322', // 4
	'131222', // 5
	'122213', // 6
	'122312', // 7
	'132212', // 8
	'221213', // 9
	'221312', // 10
	'231212', // 11
	'112232', // 12
	'122132', // 13
	'122231', // 14
	'113222', // 15
	'123122', // 16
	'123221', // 17
	'223211', // 18
	'221132', // 19
	'221231', // 20
	'213212', // 21
	'223112', // 22
	'312131', // 23
	'311222', // 24
	'321122', // 25
	'321221', // 26
	'312212', // 27
	'322112', // 28
	'322211', // 29
	'212123', // 30
	'212321', // 31
	'232121', // 32
	'111323', // 33
	'131123', // 34
	'131321', // 35
	'112313', // 36
	'132113', // 37
	'132311', // 38
	'211313', // 39
	'231113', // 40
	'231311', // 41
	'112133', // 42
	'112331', // 43
	'132131', // 44
	'113123', // 45
	'113321', // 46
	'133121', // 47
	'313121', // 48
	'211331', // 49
	'231131', // 50
	'213113', // 51
	'213311', // 52
	'213131', // 53
	'311123', // 54
	'311321', // 55
	'331121', // 56
	'312113', // 57
	'312311', // 58
	'332111', // 59
	'314111', // 60
	'221411', // 61
	'431111', // 62
	'111224', // 63
	'111422', // 64
	'121124', // 65
	'121421', // 66
	'141122', // 67
	'141221', // 68
	'112214', // 69
	'112412', // 70
	'122114', // 71
	'122411', // 72
	'142112', // 73
	'142211', // 74
	'241211', // 75
	'221114', // 76
	'413111', // 77
	'241112', // 78
	'134111', // 79
	'111242', // 80
	'121142', // 81
	'121241', // 82
	'114212', // 83
	'124112', // 84
	'124211', // 85
	'411212', // 86
	'421112', // 87
	'421211', // 88
	'212141', // 89
	'214121', // 90
	'412121', // 91
	'111143', // 92
	'111341', // 93
	'131141', // 94
	'114113', // 95
	'114311', // 96
	'411113', // 97
	'411311', // 98
	'113141', // 99
	'114131', // 100
	'311141', // 101
	'411131', // 102
	'211412', // 103 Start A
	'211214', // 104 Start B
	'211232', // 105 Start C
	'2331112' // 106 Stop (includes 2-module termination bar)
];

const START_CODE_B = 104;
const STOP_CODE = 106;
const QUIET_ZONE_MODULES = 10;

export interface Code128Modules {
	modules: boolean[];
	width: number;
}

export interface Code128Rect {
	x: number;
	width: number;
}

export interface Code128SvgPaths {
	viewBoxWidth: number;
	rects: Code128Rect[];
}

function appendPattern(modules: boolean[], pattern: string): void {
	for (let i = 0; i < pattern.length; i += 1) {
		const isBar = i % 2 === 0;
		const run = pattern.charCodeAt(i) - 48;
		for (let j = 0; j < run; j += 1) {
			modules.push(isBar);
		}
	}
}

/**
 * Encodes a non-empty printable ASCII (32–126) string as Code 128B.
 * Returns `null` if the string is empty or contains non-ASCII / control characters.
 */
export function encodeCode128B(value: string): Code128Modules | null {
	if (value.length === 0) return null;

	const codes: number[] = [];
	for (let i = 0; i < value.length; i += 1) {
		const charCode = value.charCodeAt(i);
		if (charCode < 32 || charCode > 126) return null;
		codes.push(charCode - 32);
	}

	let checksum = START_CODE_B;
	for (let i = 0; i < codes.length; i += 1) {
		checksum += codes[i] * (i + 1);
	}
	checksum %= 103;

	const modules: boolean[] = [];

	// Left quiet zone
	for (let i = 0; i < QUIET_ZONE_MODULES; i += 1) modules.push(false);

	// Start Code B, data symbols, Mod-103 checksum, Stop (with 2-module termination bar)
	appendPattern(modules, PATTERNS[START_CODE_B]);
	for (const code of codes) {
		appendPattern(modules, PATTERNS[code]);
	}
	appendPattern(modules, PATTERNS[checksum]);
	appendPattern(modules, PATTERNS[STOP_CODE]);

	// Right quiet zone
	for (let i = 0; i < QUIET_ZONE_MODULES; i += 1) modules.push(false);

	return { modules, width: modules.length };
}

/**
 * Merges adjacent dark modules into crisp `<rect>` spans suitable for SVG rendering
 * with `shape-rendering="crispEdges"`.
 */
export function code128SvgPaths(value: string): Code128SvgPaths | null {
	const encoded = encodeCode128B(value);
	if (!encoded) return null;

	const rects: Code128Rect[] = [];
	const { modules, width } = encoded;

	let i = 0;
	while (i < width) {
		if (!modules[i]) {
			i += 1;
			continue;
		}
		const start = i;
		while (i < width && modules[i]) i += 1;
		rects.push({ x: start, width: i - start });
	}

	return { viewBoxWidth: width, rects };
}
