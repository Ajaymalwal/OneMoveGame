import React from 'react'

const Grid = ({ grid, selectedRow, selectedCol, onRowClick, onColClick }) => {
  return (
    <div className="flex justify-center items-center">
      <div className="inline-grid gap-1" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {grid.map((row, rowIdx) => (
          row.map((value, colIdx) => (
            <div
              key={`${rowIdx}-${colIdx}`}
              className={`
                w-16 h-16 flex items-center justify-center text-2xl font-bold
                rounded-lg transition-all duration-200 cursor-pointer
                ${selectedRow === rowIdx && selectedCol === null ? 'bg-accent text-dark scale-105' : ''}
                ${selectedCol === colIdx && selectedRow === null ? 'bg-accent text-dark scale-105' : ''}
                ${selectedRow !== rowIdx && selectedCol !== colIdx ? 'bg-darkAlt hover:bg-slate-700' : ''}
              `}
              onClick={() => {
                if (selectedRow === null && selectedCol === null) {
                  // First click - can be either row or col based on position
                  // For now, we'll determine this in the parent component
                }
              }}
            >
              {value}
            </div>
          ))
        ))}
      </div>
    </div>
  )
}

export default Grid
