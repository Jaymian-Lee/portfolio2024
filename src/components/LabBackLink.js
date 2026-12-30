import React from 'react';
import { Link } from 'react-router-dom';
import AnimatedIcon from './AnimatedIcon';
import './LabBackLink.css';

export default function LabBackLink({ to, children, ariaLabel }) {
  return (
    <div className="lab-nav-row">
      <Link className="lab-tool-back" to={to} aria-label={ariaLabel || children}>
        <AnimatedIcon name="arrow-left" size={17} />
        <span>{children}</span>
      </Link>
      <div data-flight-slot="" />
    </div>
  );
}
