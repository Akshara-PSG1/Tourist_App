import dynamic from "next/dynamic";

const RealTimeMap = dynamic(() => import("@/components/RealTimeMap"), { ssr: false });

export default function Page() {
	return <RealTimeMap />;
}

