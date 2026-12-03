export function toLatinDigits(value) {
	return String(value ?? '').replace(/[٠-٩۰-۹]/g, digit => {
		const codePoint = digit.codePointAt(0);
		return String(codePoint - (codePoint >= 0x06f0 ? 0x06f0 : 0x0660));
	});
}
