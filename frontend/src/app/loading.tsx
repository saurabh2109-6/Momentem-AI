import { MomentumLoader3D } from '@/components/ui/Depth3D';

export default function Loading() {
  return (
    <div className="min-h-screen bg-[#0F141E] text-[#E2E8F0] flex items-center justify-center">
      <MomentumLoader3D label="Loading Momentum..." />
    </div>
  );
}
