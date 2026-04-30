import React from 'react';
import {Trash2, EyeOff, UserPlus, UserCheck} from 'lucide-react';
import type {DisposalAction} from '../workbench/types';

export function disposalLabel(a: DisposalAction) {
  switch (a) {
    case 'hide':
      return 'Mg Hide';
    case 'fol':
      return 'Mg Fol';
    case 'fol2':
      return 'Mg Fol2';
    case 'trash':
      return 'Mg Deleted';
  }
}

export function DisposalActions({
  selected,
  onSelect,
  onClear,
  compact,
}: {
  selected?: DisposalAction;
  onSelect: (a: DisposalAction) => void;
  onClear: () => void;
  compact?: boolean;
}) {
  const btn = compact ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[10px]';
  return (
    <div className="flex flex-wrap items-center gap-0.5">
      {selected ? (
        <button
          type="button"
          onClick={onClear}
          className={`${btn} rounded font-bold border bg-orange-500 text-white border-orange-600`}
        >
          {disposalLabel(selected)}
        </button>
      ) : null}
      <button type="button" className={`${btn} rounded border bg-gray-50 hover:bg-blue-500 hover:text-white`} onClick={() => onSelect('trash')}>
        <Trash2 className="w-3 h-3 inline" />
      </button>
      <button type="button" className={`${btn} rounded border bg-gray-50 hover:bg-blue-500 hover:text-white`} onClick={() => onSelect('hide')}>
        <EyeOff className="w-3 h-3 inline" />
      </button>
      <button type="button" className={`${btn} rounded border bg-gray-50 hover:bg-blue-500 hover:text-white`} onClick={() => onSelect('fol')}>
        <UserPlus className="w-3 h-3 inline" />
      </button>
      <button type="button" className={`${btn} rounded border bg-gray-50 hover:bg-blue-500 hover:text-white`} onClick={() => onSelect('fol2')}>
        <UserCheck className="w-3 h-3 inline" />
      </button>
    </div>
  );
}
