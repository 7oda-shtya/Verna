import { useCallback, useEffect, useState } from 'react';

export default function useCountdown(initialSeconds = 0) {
	const [seconds, setSeconds] = useState(Math.max(0, Math.ceil(initialSeconds)));

	const start = useCallback(value => {
		setSeconds(Math.max(0, Math.ceil(Number(value) || 0)));
	}, []);

	useEffect(() => {
		if (!seconds) return undefined;
		const timer = setInterval(() => setSeconds(current => Math.max(0, current - 1)), 1000);
		return () => clearInterval(timer);
	}, [seconds]);

	const formatted = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
	return { seconds, formatted, start };
}
