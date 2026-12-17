/**
 * Shared `@number-flow/svelte` easing & timing presets modeled directly on GradeCompass
 * (https://github.com/barvian/number-flow), slowed slightly for smooth decimal expansion
 * and live grade updates. NumberFlow automatically respects `prefers-reduced-motion: reduce`.
 */

/** Exact spring-like linear easing curve from GradeCompass / NumberFlow. */
export const NUMBER_FLOW_EASING =
	'linear(0,.005,.019,.039,.066,.096,.129,.165,.202,.24,.278,.316,.354,.39,.426,.461,.494,.526,.557,.586,.614,.64,.665,.689,.711,.731,.751,.769,.786,.802,.817,.831,.844,.856,.867,.877,.887,.896,.904,.912,.919,.925,.931,.937,.942,.947,.951,.955,.959,.962,.965,.968,.971,.973,.976,.978,.98,.981,.983,.984,.986,.987,.988,.989,.99,.991,.992,.992,.993,.994,.994,.995,.995,.996,.996,.9963,.9967,.9969,.9972,.9975,.9977,.9979,.9981,.9982,.9984,.9985,.9987,.9988,.9989,1)';

/** Slower, deliberate digit spin for hero grades and decimal expansion. */
export const GRADE_SPIN_TIMING: EffectTiming = {
	duration: 600,
	easing: NUMBER_FLOW_EASING
};

/** Coordinated horizontal width/layout glide when decimals expand/collapse or digits shift. */
export const GRADE_TRANSFORM_TIMING: EffectTiming = {
	duration: 550,
	easing: NUMBER_FLOW_EASING
};

/** Smooth fade for newly entering/leaving decimal digits. */
export const GRADE_OPACITY_TIMING: EffectTiming = {
	duration: 350,
	easing: 'ease-out'
};

/** Slightly snappier digit spin for table cells and target solver readouts. */
export const CELL_SPIN_TIMING: EffectTiming = {
	duration: 450,
	easing: NUMBER_FLOW_EASING
};
