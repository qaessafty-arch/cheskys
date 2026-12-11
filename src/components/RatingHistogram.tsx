import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

export interface HistogramBucket {
  range: string;
  count: number;
  start: number;
}

// The leaderboard's rating distribution. Kept in its own module so the charting library
// loads with the chart, not with the leaderboard list.
const RatingHistogram: React.FC<{ data: HistogramBucket[]; userBracketStart: number | null }> = ({ data, userBracketStart }) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
      <XAxis
        dataKey="range"
        tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
        axisLine={false}
        tickLine={false}
      />
      <YAxis
        tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
        axisLine={false}
        tickLine={false}
      />
      <Tooltip
        cursor={{ fill: 'rgba(255,255,255,0.05)' }}
        contentStyle={{ backgroundColor: 'rgba(0,0,0,0.8)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }}
        itemStyle={{ color: '#fff', fontSize: '12px', fontWeight: 'bold' }}
        labelStyle={{ color: 'rgba(255,255,255,0.5)', fontSize: '10px', marginBottom: '4px' }}
      />
      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
        {data.map((entry, index) => (
          // Highlight the user's bracket
          <Cell
            key={`cell-${index}`}
            fill={entry.start === userBracketStart ? '#F5C453' : 'rgba(82, 103, 58, 0.6)'}
          />
        ))}
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);

export default RatingHistogram;
