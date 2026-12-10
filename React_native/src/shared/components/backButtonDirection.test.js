import fs from 'node:fs'
import path from 'node:path'

const sourceRoot = path.resolve(__dirname, '../../')
const sourceFiles = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
	const entryPath = path.join(directory, entry.name)
	if (entry.isDirectory()) return sourceFiles(entryPath)
	return /\.(jsx?|tsx?)$/.test(entry.name) ? [entryPath] : []
})

test('back-button Pressables use the RTL-aware BackIcon', () => {
	const directBackIcon = /<Ionicons\b[^>]*\bname\s*=\s*['"](?:arrow-back|chevron-back)['"]/s
	const backPressable = /<Pressable\b([^>]*)>([\s\S]*?)<\/Pressable>/g
	const violations = sourceFiles(sourceRoot).flatMap(file => {
		const source = fs.readFileSync(file, 'utf8')
		return [...source.matchAll(backPressable)]
			.filter(([, opening, contents]) => /\bonPress\s*=/.test(opening)
				&& /(?:goBack|handleBack|backPress)/.test(opening)
				&& directBackIcon.test(contents))
			.map(() => path.relative(sourceRoot, file))
	})
	expect(violations).toEqual([])
})
