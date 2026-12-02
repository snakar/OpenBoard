import { useRealtimeStore } from '../services/realtimeService'

export function RemoteCursors() {
  const collaborators = useRealtimeStore((s) => s.collaborators)

  if (collaborators.length === 0) return null

  return (
    <div className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 2500 }}>
      {collaborators.map((peer) => {
        if (!peer.cursor) return null
        return (
          <div
            key={peer.clientId}
            className="absolute left-0 top-0 transition-transform duration-75 ease-out"
            style={{
              transform: `translate3d(${peer.cursor.x}px, ${peer.cursor.y}px, 0)`,
            }}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              className="drop-shadow-xs"
            >
              <path
                d="M2 2L7.5 16L10 10L16 7.5L2 2Z"
                fill={peer.color}
                stroke="#ffffff"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
            <div
              className="ml-3 -mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm"
              style={{ backgroundColor: peer.color }}
            >
              {peer.name}
            </div>
          </div>
        )
      })}
    </div>
  )
}
