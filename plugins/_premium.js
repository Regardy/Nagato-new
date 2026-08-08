let handler = m => m

handler.before = async function (m) {
    let user = db.data.users[m.sender]
    
    // Kasih tembok ini biar ga nyungsep pas datanya kosong
    if (!user) return 
    
    if (user.role === 'Premium user' && user.premiumTime < Date.now()) {
        user.role = 'Free user'
        user.premiumTime = 0
        user.premium = false
    }
}

export default handler
