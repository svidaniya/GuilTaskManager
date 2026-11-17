import type { Profile } from '../../../../shared/profile'

export function ProfileAvatar({
  profile
}: {
  profile: Pick<Profile, 'avatar' | 'name'>
}): React.JSX.Element {
  return profile.avatar ? (
    <img src={profile.avatar} alt="" className="profile-photo" />
  ) : (
    <span aria-hidden="true">{profile.name.slice(0, 1).toLocaleUpperCase('pt-BR') || 'G'}</span>
  )
}
