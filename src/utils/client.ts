import { createClient ,type RedisClientType} from "redis";

let client: RedisClientType | null= null;

export async function initializeRedisClient(): Promise<RedisClientType> {

    if(!client){
        client=createClient({
            url: process.env.REDIS_URL

        });

        client.on('error',(error:Error)=>{
            console.error('Redis Client Error',error);
        });

        client.on('connect',()=>{
            console.log('Redis client connected');
        });

        client.on('disconnect',()=>{
            console.log('Redis client disconnected');
        });

        try{
            await client.connect();
        }catch(error){
            console.error('Error connecting to Redis:',error);
            throw new Error('Redis connection failed');
        }     
        
    }
    return client;
}

export async function disconnectRedisClient(): Promise<void>{
    if(client){
        await client.quit();
        client=null;
        console.log("Redis client disconnected successfully");
    }
}


let redisClientInstance: RedisClientType | null=null;

export async function getRedisClient(): Promise<RedisClientType>{
    if(!redisClientInstance){
        redisClientInstance=await initializeRedisClient();
    }

    return redisClientInstance;
}
