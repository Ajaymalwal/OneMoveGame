import React from 'react'
import tonSvg from '../../assets/ton.svg'

const TonIcon = ({ className = 'w-5 h-5', title = 'TON' }) => {
  return (
    <img
      src={tonSvg}
      alt={title}
      className={className}
      draggable={false}
      loading="lazy"
    />
  )
}

export default TonIcon
