/**
 * The help and setup screenshots in `static/`: a WebP at about twice the width it is shown at,
 * with the original PNG as the fallback. `width` and `height` are the PNG's own, so the page
 * keeps the room for each one while it loads.
 */
const SIZES = {
	'help/1-signin-email': [804, 1242],
	'help/2-forgot-password': [808, 528],
	'help/3-create-password': [2000, 1152],
	'help/studentvue-more-options': [961, 1242],
	'classroom/authorize': [2000, 1112],
	'classroom/blank-editor': [2000, 1156],
	'classroom/consent-continue': [2000, 1108],
	'classroom/deploy-dialog': [1518, 1188],
	'classroom/deployed': [1522, 1180],
	'classroom/grant-permissions': [1776, 642],
	'classroom/share-anyway': [762, 496],
	'classroom/share-dialog': [1533, 879]
} as const;

type Path = keyof typeof SIZES;

/** A Classroom setup screenshot's file name, without folder or extension. */
export type ScreenshotName = Extract<Path, `classroom/${string}`> extends `classroom/${infer Name}` ? Name : never;

export const SCREENSHOT_PATHS = Object.keys(SIZES) as Path[];

export function screenshot(path: Path): { src: string; webp: string; width: number; height: number } {
	const [width, height] = SIZES[path];
	return { src: `/${path}.png`, webp: `/${path}.webp`, width, height };
}
