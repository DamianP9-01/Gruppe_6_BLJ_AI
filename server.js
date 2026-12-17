const http=require('node:http')
const page=require('node:fs').readFileSync(__dirname+'/index.html')
const server=http.createServer((req,res)=>{
 const path=req.url.split('?')[0]
 const health=path==='/health'
 const code=!['GET','HEAD'].includes(req.method)?405:health||path==='/'||/^\/device\/[A-Z]+-\d{3}$/.test(path)?200:404
 res.writeHead(code,{'Content-Type':(health?'application/json':'text/html')+'; charset=utf-8','Permissions-Policy':'camera=(self), microphone=()', 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
 res.end(code!==200?String(code):health?'{"status":"ok"}':page)
 console.log(JSON.stringify({status:code,route:health?'health':path==='/'?'home':'other'}))
})
if(require.main===module)server.listen(Number(process.env.PORT||3000),'0.0.0.0')
module.exports=server
