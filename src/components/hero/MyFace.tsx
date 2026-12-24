/** 画面里代表「你」的那张脸：你自己的头像；没设头像就是名字的第一个字。主角是用户自己，不另画一个人 */
import type { CSSProperties } from 'react';
import { useAppStore } from '@/store';
import './hero.css';
import { copyText } from '@/i18n/core';

export const MyFace = ({ className = '', style }: { className?: string; style?: CSSProperties }) => {
  const user = useAppStore((s) => s.user);
  return <span className={`my-face ${className}`} style={style}>{user?.avatarDataUrl ? <img src={user.avatarDataUrl} alt="" /> : <b>{(user?.name || copyText('客')).slice(0, 1)}</b>}</span>;
};
