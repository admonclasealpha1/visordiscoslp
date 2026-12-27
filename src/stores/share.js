import { defineStore } from 'pinia'
import { auth, db, functions } from '@/services/firebase'
import { httpsCallable } from 'firebase/functions'
import {
  collection,
  getDocs,
  query,
  where,
} from 'firebase/firestore'

const inviteCollection = () => collection(db, 'lp_share_invites')
const pendingInvitesQuery = (uid) => query(inviteCollection(), where('targetUid', '==', uid), where('status', '==', 'pending'))

const sendInviteFn = httpsCallable(functions, 'sendLpShareInvite')
const acceptInviteFn = httpsCallable(functions, 'acceptLpShareInvite')
const rejectInviteFn = httpsCallable(functions, 'rejectLpShareInvite')

export const useShareStore = defineStore('share', {
  state: () => ({
    invites: [],
    loading: false,
    sending: false,
  }),
  actions: {
    async fetchPendingInvites() {
      const uid = auth.currentUser?.uid
      if (!uid) {
        this.invites = []
        return []
      }
      this.loading = true
      try {
        const snap = await getDocs(pendingInvitesQuery(uid))
        if (auth.currentUser?.uid !== uid) return []
        this.invites = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const aMs = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0
            const bMs = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0
            return bMs - aMs
          })
        return this.invites
      } finally {
        if (auth.currentUser?.uid === uid) this.loading = false
      }
    },
    async sendInvite({ lpId, email }) {
      this.sending = true
      try {
        const result = await sendInviteFn({
          lpId,
          email,
        })
        return result.data
      } finally {
        this.sending = false
      }
    },
    async acceptInvite(inviteId) {
      const result = await acceptInviteFn({ inviteId })
      await this.fetchPendingInvites()
      return result.data
    },
    async rejectInvite(inviteId) {
      const result = await rejectInviteFn({ inviteId })
      await this.fetchPendingInvites()
      return result.data
    },
  },
})
