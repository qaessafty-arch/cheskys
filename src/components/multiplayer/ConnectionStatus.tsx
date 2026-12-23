import React from 'react';
import { motion } from 'motion/react';
import { Activity, Signal, Zap } from 'lucide-react';

interface ConnectionStatusProps {
  status: 'online' | 'syncing' | 'offline';
  /** Measured delay in ms; shown only when it is really known. */
  latency?: number;
  syncMessage?: string;
}

export const ConnectionStatus: React.FC<ConnectionStatusProps> = ({ 
  status, 
  latency,
  syncMessage = "Everything is up to date" 
}) => {
  const getStatusColor = () => {
    switch (status) {
      case 'online': return 'text-ui-success-text';
      case 'syncing': return 'text-ui-warning-text';
      case 'offline': return 'text-ui-danger-text';
    }
  };

  const getStatusBg = () => {
    switch (status) {
      case 'online': return 'bg-ui-success';
      case 'syncing': return 'bg-ui-warning';
      case 'offline': return 'bg-ui-danger';
    }
  };

  return (
    <div className="flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-2 glass-frost text-[10px] font-black uppercase tracking-widest whitespace-nowrap">
      <div className="flex items-center gap-2">
        <div className={`status-indicator w-2 h-2 ${getStatusBg()}`} />
        <span className={getStatusColor()}>{status}</span>
      </div>
      
      {latency !== undefined && (
        <>
          <div className="h-3 w-[1px] bg-ui-fill-2" />
          <div className="flex items-center gap-1.5 text-ui-text-2">
            <Signal size={12} className={latency > 150 ? 'text-ui-danger-text' : 'text-ui-success-text'} />
            <span>{latency}ms</span>
          </div>
        </>
      )}

      <div className="h-3 w-[1px] bg-ui-fill-2" />

      <div className="flex items-center gap-1.5 text-ui-text-2">
        <Activity size={12} className={status === 'syncing' ? 'animate-spin' : ''} />
        <span>{syncMessage}</span>
      </div>
    </div>
  );
};
