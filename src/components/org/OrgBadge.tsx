/**
 * 好友卡上的组织小章：对方和我在同一个组织，就挂那个组织的徽记和名字；两个组织都同在就挂两枚（PRD §12.8）。
 * 名字写全，一行真放不下才省略。数据来自 cloudSocial.orgs（社交同步时拉），不另外请求。
 */
import { TagShell } from '@/components/cooperation/PactTag';
import { copyFill } from '@/i18n/source';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { OrgEmblem } from './OrgEmblem';

export const OrgBadge = ({ userId }: { userId: string | undefined }) => {
  // 选成一个字符串（原始值），组织没变就不重渲染
  const key = useCloudSocialStore((s) => (userId ? s.orgs.filter((v) => v.me.userId !== userId && v.members.some((m) => m.userId === userId)).map((v) => `${v.org.id}\u0001${v.org.emblem}\u0001${v.org.name}`).join('\u0002') : ''));
  return (
    <>
      {(key ? key.split('\u0002') : []).map((x) => {
        const [id, emblem, name] = x.split('\u0001');
        return <TagShell key={id} tone="plain" seed={name.length + 0.6} label={copyFill('同在「{0}」', name)}><OrgEmblem id={emblem} size={10} className="mr-1" style={{ display: 'inline', verticalAlign: '-1px' }} />{name}</TagShell>;
      })}
    </>
  );
};
