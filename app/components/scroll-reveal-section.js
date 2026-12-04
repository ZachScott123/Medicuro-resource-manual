"use client";

import { useEffect, useRef, useState } from "react";

export default function ScrollRevealSection({ as: Element = "section", children, className = "", ...props }) {
	const sectionRef = useRef(null);
	const [isVisible, setIsVisible] = useState(false);

	useEffect(() => {
		const section = sectionRef.current;
		if (!section) return;

		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting && entry.intersectionRatio >= 0) {
				setIsVisible(true);
				observer.disconnect();
			}
		}, { threshold: 0 });

		observer.observe(section);
		return () => observer.disconnect();
	}, []);

	return (
		<Element
			ref={sectionRef}
			className={`scroll-reveal ${className}${isVisible ? " is-visible" : ""}`}
			{...props}
		>
			{children}
		</Element>
	);
}
